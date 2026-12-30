const { ApiError } = require('./errors')
const { digest, authenticate, takeQuota, DAY } = require('./access')
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])) : value
async function begin(repo,c,token,requestId,payload,now) {
  return repo.transaction(async tx => {
    const auth = await authenticate(tx,c,token,now)
    const id = digest(c,'request',`${auth.inviteId}:${requestId}`)
    const payloadDigest = digest(c,'payload',JSON.stringify(stable(payload)))
    const existing = await tx.get('model_requests',id)
    if (existing) throw new ApiError(existing.payloadDigest !== payloadDigest ? 'REQUEST_CONFLICT' : existing.status === 'in_progress' ? 'REQUEST_IN_PROGRESS' : 'REQUEST_ALREADY_FINISHED',409)
    await tx.set('model_requests',id,{schemaVersion:1,inviteId:auth.inviteId,sessionDigest:auth.sessionDigest,payloadDigest,status:'in_progress',createdAt:now,expiresAt:now+DAY,attemptCount:0})
    return {id,token}
  })
}
async function reserve(repo,c,request,now) {
  return repo.transaction(async tx => {
    const auth = await authenticate(tx,c,request.token,now)
    const record = await tx.get('model_requests',request.id)
    if (!record || record.status !== 'in_progress' || record.sessionDigest !== auth.sessionDigest || !Number.isInteger(record.attemptCount) || record.attemptCount < 0 || record.attemptCount >= 2) throw new ApiError('REQUEST_CONFLICT',409)
    await takeQuota(tx,c,'global_day',digest(c,'scope','global'),now,DAY,c.globalDaily)
    await takeQuota(tx,c,'invite_day',auth.inviteId,now,DAY,auth.invite.dailyAttemptLimit)
    await takeQuota(tx,c,'session_minute',auth.sessionDigest,now,60000,c.sessionMinute)
    const attemptNo = record.attemptCount+1, id = `${request.id}-${attemptNo}`
    await tx.set('model_requests',request.id,{...record,attemptCount:attemptNo})
    await tx.set('model_attempts',id,{schemaVersion:1,requestId:request.id,attemptNo,status:'reserved',createdAt:now,expiresAt:now+7*DAY})
    return id
  })
}
async function finishAttempt(repo,id,data,now) {
  await repo.transaction(async tx => {
    const record = await tx.get('model_attempts',id)
    if (!record) throw new Error('ATTEMPT_MISSING')
    await tx.set('model_attempts',id,{...record,...data,finishedAt:now})
  })
}
async function finishRequest(repo,id,source,reason,now) {
  await repo.transaction(async tx => {
    const record = await tx.get('model_requests',id)
    if (!record) throw new Error('REQUEST_MISSING')
    await tx.set('model_requests',id,{...record,status:'finished',source,...(reason ? {reason}:{}),finishedAt:now})
  })
}
module.exports = {begin,reserve,finishAttempt,finishRequest}
