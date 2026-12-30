const { createHmac, randomBytes } = require('node:crypto')
const { ApiError } = require('./errors')
const DAY = 86400000
const digest = (c, domain, value) => createHmac('sha256',c.secret).update(`${domain}:${value}`).digest('hex')
const validInvite = (v, now) => v && v.status === 'active' && Number.isFinite(v.expiresAt) && v.expiresAt > now && Number.isSafeInteger(v.dailyAttemptLimit) && v.dailyAttemptLimit > 0
async function takeQuota(tx, c, scope, subject, now, duration, limit) {
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new ApiError('UNAVAILABLE',503)
  const start = Math.floor(now / duration) * duration
  const id = digest(c,'quota',`${c.envId}:${scope}:${subject}:${start}`)
  const record = await tx.get('quota_windows',id)
  if (record && (!Number.isSafeInteger(record.used) || record.used < 0)) throw new ApiError('UNAVAILABLE',503)
  if ((record?.used || 0) >= limit) throw new ApiError('RATE_LIMITED',429,Math.max(1,Math.ceil((start + duration - now)/1000)))
  await tx.set('quota_windows',id,{schemaVersion:1,scope,subjectDigest:subject,windowStart:start,windowEnd:start+duration,used:(record?.used || 0)+1,expiresAt:start+duration+7*DAY})
}
async function authenticate(tx,c,token,now) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new ApiError('ACCESS_DENIED',401)
  const sessionDigest = digest(c,'token',token)
  const session = await tx.get('beta_access_sessions',sessionDigest)
  if (!session || session.status !== 'active') throw new ApiError('ACCESS_DENIED',401)
  if (!Number.isFinite(session.expiresAt) || session.expiresAt <= now) throw new ApiError('ACCESS_EXPIRED',401)
  const invite = await tx.get('beta_invites',session.inviteId)
  if (!validInvite(invite,now) || session.cloudConsentVersion !== c.consentVersion) throw new ApiError('ACCESS_DENIED',403)
  return {sessionDigest,session,invite,inviteId:session.inviteId}
}
async function exchange(repo,c,body,now) {
  // Commit the exchange throttle even if the invite is invalid. Never trust X-Forwarded-For.
  await repo.transaction(tx => takeQuota(tx,c,'exchange_minute',digest(c,'scope','global'),now,60000,c.exchangeMinute))
  const token = randomBytes(32).toString('hex')
  const tokenId = digest(c,'token',token), inviteId = digest(c,'invite',body.inviteCode)
  return repo.transaction(async tx => {
    const invite = await tx.get('beta_invites',inviteId)
    if (!validInvite(invite,now) || !Number.isSafeInteger(invite.usedSessions) || !Number.isSafeInteger(invite.maxSessions) || invite.usedSessions < 0 || invite.usedSessions >= invite.maxSessions) throw new ApiError('ACCESS_DENIED',403)
    const expiresAt = Math.min(now+c.sessionMs,invite.expiresAt)
    await tx.set('beta_invites',inviteId,{...invite,usedSessions:invite.usedSessions+1})
    await tx.set('beta_access_sessions',tokenId,{schemaVersion:1,inviteId,status:'active',createdAt:now,expiresAt,cloudConsentVersion:c.consentVersion,cloudConsentAt:now})
    return {token,expiresAt}
  })
}
async function revoke(repo,c,token,now) {
  await repo.transaction(async tx => {
    const auth = await authenticate(tx,c,token,now)
    await tx.set('beta_access_sessions',auth.sessionDigest,{...auth.session,status:'revoked',revokedAt:now})
  })
}
module.exports = { digest, authenticate, exchange, revoke, takeQuota, DAY }
