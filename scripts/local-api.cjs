// Loopback-only integration harness. No real model/network calls, no durable DB.
const http=require('node:http')
const {randomBytes}=require('node:crypto')
const {memoryRepository}=require('../cloudfunctions/shelterApi/memory-repository')
const {createHandler}=require('../cloudfunctions/shelterApi/http')
const {loadConfig}=require('../cloudfunctions/shelterApi/config')
const {digest}=require('../cloudfunctions/shelterApi/access')
;(async()=>{
  const simulated=process.argv.includes('--stub-model')
  const config={...loadConfig({}),envId:'local-test-only',secret:randomBytes(32).toString('hex'),enabled:simulated,
    origins:['http://127.0.0.1:10086','http://localhost:10086'],apiUrl:'https://stub.invalid',apiKey:'not-a-real-key',model:'simulated',
    providerNotice:'本地接口模拟测试，未使用真实 AI，记录随测试服务重启清空。',globalDaily:1000}
  const repo=memoryRepository(),code='local-test-invite-not-for-production'
  await repo.transaction(tx=>tx.set('beta_invites',digest(config,'invite',code),{schemaVersion:1,status:'active',expiresAt:Date.now()+86400000,maxSessions:100,usedSessions:0,dailyAttemptLimit:20}))
  const handler=createHandler({repo,config,fetchImpl:require('./local-model.cjs')})
  http.createServer(async(req,res)=>{
    const chunks=[];let length=0
    for await(const chunk of req) {length+=chunk.length;if(length>24000){res.writeHead(413);res.end();return}chunks.push(chunk)}
    try {
      const result=await handler({httpMethod:req.method,path:req.url,headers:req.headers,body:Buffer.concat(chunks).toString('utf8')})
      const body=result.body ? JSON.parse(result.body) : null
      if(req.url==='/api/v1/status' && body?.data) body.data.simulated=true
      res.writeHead(result.statusCode,result.headers);res.end(result.statusCode===204?'':JSON.stringify(body))
    } catch {res.writeHead(503);res.end(JSON.stringify({ok:false,error:{code:'UNAVAILABLE'}}))}
  }).listen(10087,'127.0.0.1',()=>console.log(`Local test API http://127.0.0.1:10087 — ${simulated?'SIMULATED responses; test invite: '+code:'model disabled'}. No CloudBase or real provider calls.`))
})()
