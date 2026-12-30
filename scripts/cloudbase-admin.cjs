// Run manually in a trusted server environment. Never bundle this script for clients.
const {randomBytes}=require('node:crypto')
const {writeFileSync}=require('node:fs')
const cloudbase=require('../cloudfunctions/shelterApi/node_modules/@cloudbase/node-sdk')
const {loadConfig,configured}=require('../cloudfunctions/shelterApi/config')
const {cloudRepository}=require('../cloudfunctions/shelterApi/repository')
const {digest,DAY}=require('../cloudfunctions/shelterApi/access')
const schema=require('../database/cloudbase-schema.json')
const c=loadConfig(),command=process.argv[2]
const integer=(name,fallback)=>{const n=Number(process.env[name]||fallback);if(!Number.isSafeInteger(n)||n<=0)throw Error(name);return n}
;(async()=>{
  if(!configured(c)) throw Error('Set CLOUDBASE_ENV_ID and ACCESS_HMAC_SECRET in the trusted environment')
  const app=cloudbase.init({env:c.envId,timeout:5000}),db=app.database(),repo=cloudRepository(db)
  if(command==='init') {
    for(const {name} of schema.collections) {
      const result=await db.createCollection(name)
      if(result.code) throw Error(`Create ${name} returned ${result.code}; inspect console before continuing`)
      console.log(`Created ${name}`)
    }
    console.log('Apply deny-all client rules and indexes from database/cloudbase-schema.json in the CloudBase console before opening HTTP access.')
  } else if(command==='invite') {
    const output=process.env.INVITE_OUTPUT_FILE
    if(!output) throw Error('INVITE_OUTPUT_FILE is required; raw code will only be written to this protected file')
    const code=randomBytes(32).toString('base64url'),id=digest(c,'invite',code),now=Date.now()
    // Save first. If DB creation fails, delete the unused private file manually.
    writeFileSync(output,`${code}\n`,{mode:0o600,flag:'wx'})
    await repo.transaction(async tx=>{
      if(await tx.get('beta_invites',id)) throw Error('Unexpected invitation ID collision')
      await tx.set('beta_invites',id,{schemaVersion:1,status:'active',createdAt:now,expiresAt:now+integer('INVITE_VALID_DAYS',7)*DAY,maxSessions:integer('INVITE_MAX_SESSIONS',20),usedSessions:0,dailyAttemptLimit:integer('INVITE_DAILY_ATTEMPT_LIMIT',20)})
    })
    console.log(`Invitation created. Digest: ${id}. Raw code saved to the requested private file.`)
  } else if(command==='revoke') {
    const id=process.env.INVITE_DIGEST
    if(!/^[a-f0-9]{64}$/.test(id||'')) throw Error('INVITE_DIGEST required')
    await repo.transaction(async tx=>{const value=await tx.get('beta_invites',id);if(!value)throw Error('Invite not found');await tx.set('beta_invites',id,{...value,status:'revoked',revokedAt:Date.now()})})
    console.log('Invitation revoked; existing tokens will fail their next authorization check.')
  } else if(command==='cleanup') {
    const now=Date.now();let deleted=0
    for(const {name} of schema.collections) {
      // Bounded batch: run again or schedule daily. Retention is never used as authorization.
      const rules=name==='beta_invites'?[{expiresAt:db.command.lt(now-30*DAY)},{status:'revoked',revokedAt:db.command.lt(now-30*DAY)}]:[{expiresAt:db.command.lt(now-(name==='beta_access_sessions'?DAY:0))}]
      for(const where of rules) {
        const result=await db.collection(name).where(where).limit(100).get()
        if(result.code || !Array.isArray(result.data)) throw Error(`Cleanup read failed for ${name}`)
        for(const row of result.data) {
          const removed=await db.collection(name).doc(row._id).remove()
          if(removed.code) throw Error(`Cleanup removal failed for ${name}`)
          deleted++
        }
      }
    }
    console.log(`Expired technical documents removed: ${deleted}`)
  } else throw Error('Usage: node scripts/cloudbase-admin.cjs init|invite|revoke|cleanup')
})().catch(error=>{console.error(`Operation stopped: ${/^[A-Z0-9_]{1,80}$/.test(error.code||'') ? error.code : 'CONFIG_OR_OPERATION_FAILED'}. Check required variables, target environment and permissions; raw SDK errors are not logged.`);process.exitCode=1})
