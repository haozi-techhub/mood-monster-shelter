const { ApiError } = require('./errors')
const { configured, modelReady } = require('./config')
const { keys, string, validateTurn, risk } = require('./validation')
const { exchange,revoke } = require('./access')
const { begin,reserve,finishAttempt,finishRequest } = require('./quota')
const { fallbackResponse,safetyResult } = require('./agent')
const { rewrite } = require('./provider')
const createCoreHandler = ({repo,config:c,now=Date.now,fetchImpl=fetch}) => async (event={}, lifecycle={aborted:false}) => {
  const arrivedAt=now()
  const headers=Object.fromEntries(Object.entries(event.headers||{}).map(([k,v])=>[k.toLowerCase(),v]))
  const cors={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'}
  const output=(statusCode,body,extra={})=>({statusCode,headers:{...cors,...extra},body:statusCode===204 ? '' : JSON.stringify(body),isBase64Encoded:false})
  let requestId
  try {
    const origin=headers.origin
    if(origin && !c.origins.includes(origin)) throw new ApiError('ACCESS_DENIED',403)
    if(origin) cors['Access-Control-Allow-Origin']=origin
    const method=event.httpMethod
    const rawPath=event.path || ''
    if(c.basePath && rawPath !== c.basePath && !rawPath.startsWith(`${c.basePath}/`)) throw new ApiError('NOT_FOUND',404)
    const path=(c.basePath ? rawPath.slice(c.basePath.length) : rawPath).split('?')[0]
    if(method==='OPTIONS') return output(204,null,{'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'})
    if(method==='GET' && path==='/api/v1/status') return output(200,{ok:true,data:{protocolVersion:1,cloudAvailable:modelReady(c),consentVersion:c.consentVersion,providerNotice:c.providerNotice}})
    if(!configured(c) || !repo) throw new ApiError('UNAVAILABLE',503)
    const token=(headers.authorization || '').replace(/^Bearer /,'')
    if(method==='DELETE' && path==='/api/v1/access/session') {await revoke(repo,c,token,now());return output(200,{ok:true})}
    if(method!=='POST' || !['/api/v1/access/exchange','/api/v1/agent/turn'].includes(path)) throw new ApiError('NOT_FOUND',404)
    if(!/^application\/json(?:;|$)/i.test(headers['content-type'] || '')) throw new ApiError('INVALID_REQUEST')
    if(typeof event.body!=='string' || event.body.length>24000) throw new ApiError('INVALID_REQUEST')
    const raw=event.isBase64Encoded ? Buffer.from(event.body,'base64').toString('utf8') : event.body
    if(Buffer.byteLength(raw)>16384) throw new ApiError('INVALID_REQUEST')
    let body; try {body=JSON.parse(raw)} catch {throw new ApiError('INVALID_REQUEST')}
    if(path==='/api/v1/access/exchange') {
      if(!keys(body,['inviteCode','cloudConsentVersion','cloudConsentAccepted']) || !string(body.inviteCode,128,24) || !/^[A-Za-z0-9_-]+$/.test(body.inviteCode) || body.cloudConsentVersion!==c.consentVersion || body.cloudConsentAccepted!==true) throw new ApiError('INVALID_REQUEST')
      if(!modelReady(c)) throw new ApiError('UNAVAILABLE',503)
      return output(200,{ok:true,data:await exchange(repo,c,body,now())})
    }
    if(!keys(body,['requestId','turn']) || !string(body.requestId,100,16) || !/^[A-Za-z0-9_-]+$/.test(body.requestId)) throw new ApiError('INVALID_REQUEST')
    requestId=body.requestId
    const turn=validateTurn(body.turn)
    const request=await begin(repo,c,token,requestId,turn,now())
    const fallback=risk(turn)?safetyResult():fallbackResponse(turn)
    if(fallback.phase==='safety_handoff') {await finishRequest(repo,request.id,'safety',null,now());return output(200,{ok:true,data:fallback,meta:{requestId,source:'safety'}})}
    if(turn.understandingVersion===2 && (!turn.userMessage.trim() || turn.forcePlan || turn.userMessage==='直接给我方案')) {
      await finishRequest(repo,request.id,'fallback','local_control',now())
      return output(200,{ok:true,data:fallback,meta:{requestId,source:'fallback',reason:'local_control'}})
    }
    if(!modelReady(c)) {await finishRequest(repo,request.id,'fallback','not_configured',now());return output(200,{ok:true,data:fallback,meta:{requestId,source:'fallback',reason:'not_configured'}})}
    const start=arrivedAt; let reason='provider_error'
    for(let attempt=0;attempt<2;attempt++) {
      const remaining=c.totalMs-(now()-start)
      if(lifecycle.aborted || remaining<=0) {reason='timeout';break}
      let attemptId
      try {attemptId=await reserve(repo,c,request,now())}
      catch(error) {await finishRequest(repo,request.id,'fallback',error.code==='RATE_LIMITED'?'rate_limited':'unavailable',now());throw error}
      const started=now()
      let generated
      try {
        const budget=Math.min(c.attemptMs,c.totalMs-(now()-start))
        if(lifecycle.aborted || budget<=0) {reason='timeout';await finishAttempt(repo,attemptId,{status:'unknown',reason,latencyMs:0},now());break}
        generated=await rewrite(c,turn,fallback,fetchImpl,budget)
      } catch(error) {
        reason=error.reason || 'provider_error'
        await finishAttempt(repo,attemptId,{status:reason==='timeout'?'unknown':'failed',reason,latencyMs:now()-started,...(Number.isInteger(error.providerStatus)?{providerStatus:error.providerStatus}:{})},now())
        if(reason==='unsafe_output' || (turn.understandingVersion===2 && reason!=='invalid_output')) break
        continue
      }
      await finishAttempt(repo,attemptId,{status:'succeeded',latencyMs:now()-started,providerStatus:generated.providerStatus,...generated.usage},now())
      const data=generated.data || {...fallback,reply:generated.reply}
      const source=data.phase==='safety_handoff'?'safety':'model'
      await finishRequest(repo,request.id,source,null,now())
      return output(200,{ok:true,data,meta:{requestId,source}})
    }
    await finishRequest(repo,request.id,'fallback',reason,now())
    return output(200,{ok:true,data:fallback,meta:{requestId,source:'fallback',reason}})
  } catch(error) {
    const known=error instanceof ApiError
    const status=known?error.status:503, code=known?error.code:'UNAVAILABLE'
    return output(status,{ok:false,...(requestId?{requestId}:{}),error:{code,...(error.retryAfterSeconds?{retryAfterSeconds:error.retryAfterSeconds}:{})}},error.retryAfterSeconds?{'Retry-After':String(error.retryAfterSeconds)}:{})
  }
}
const createHandler = options => {
  const core=createCoreHandler(options)
  return async event => {
    const lifecycle={aborted:false};let timer
    const deadline=new Promise(resolve=>{timer=setTimeout(()=>{
      lifecycle.aborted=true
      const origin=Object.entries(event?.headers||{}).find(([k])=>k.toLowerCase()==='origin')?.[1]
      resolve({statusCode:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...(options.config.origins.includes(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})},body:JSON.stringify({ok:false,error:{code:'UNAVAILABLE'}}),isBase64Encoded:false})
    },options.config.totalMs)})
    try {return await Promise.race([core(event,lifecycle),deadline])} finally {clearTimeout(timer)}
  }
}
module.exports = {createHandler}
