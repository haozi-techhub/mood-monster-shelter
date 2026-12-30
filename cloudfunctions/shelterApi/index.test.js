const test=require('node:test')
const assert=require('node:assert/strict')
const {createHandler}=require('./http')
const {memoryRepository}=require('./memory-repository')
const {loadConfig}=require('./config')
const {digest}=require('./access')
const {cloudRepository}=require('./repository')
const turn={sessionId:'test-session',userMessage:'我想做作品集，但担心做不好，还有点劲，给我5分钟。',phase:'intake',slots:{},recentTurns:[],memoryContext:[],clarificationCount:0}
const modelResponse=reply=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({reply})}}],usage:{prompt_tokens:88,completion_tokens:12}}),{status:200})
async function fixture(options={}) {
  let clock=Date.UTC(2026,8,24,12),calls=0
  const config={...loadConfig({}),envId:'test-env',secret:'test-secret-'.repeat(4),enabled:true,apiKey:'fake-key',apiUrl:'https://model.invalid/chat',model:'fake',providerNotice:'测试，不访问供应商',globalDaily:1000,origins:['https://app.example'],...options.config}
  const repo=memoryRepository(),code='test-invite-'.repeat(4),id=digest(config,'invite',code)
  await repo.transaction(tx=>tx.set('beta_invites',id,{status:'active',expiresAt:clock+86400000,maxSessions:100,usedSessions:0,dailyAttemptLimit:options.inviteLimit||20,schemaVersion:1}))
  const handler=createHandler({repo:options.repo||repo,config,now:()=>clock,fetchImpl:async(...args)=>{calls++;return options.fetchImpl?options.fetchImpl(...args):modelResponse('这份在意被看见了，我们慢慢来。')}})
  const request=async(path,body,token,method='POST',extra={})=>{
    const res=await handler({httpMethod:method,path,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),...extra})
    return {status:res.statusCode,...JSON.parse(res.body),headers:res.headers}
  }
  const exchange=()=>request('/api/v1/access/exchange',{inviteCode:code,cloudConsentVersion:'cloud-v2',cloudConsentAccepted:true})
  const send=(token,requestId='request-id-00000001',changes={})=>request('/api/v1/agent/turn',{requestId,turn:{...turn,...changes}},token)
  return {repo,config,code,id,request,exchange,send,calls:()=>calls,tick:ms=>{clock+=ms}}
}
test('默认关闭模型，不配置密钥、额度或说明不能兑换',async()=>{
  const f=await fixture({config:{enabled:false}})
  assert.equal((await f.request('/api/v1/status',null,null,'GET')).data.cloudAvailable,false)
  assert.equal((await f.exchange()).status,503);assert.equal(f.calls(),0)
})
test('未经同意和未认证请求不调用模型；不信任直接云函数事件',async()=>{
  const f=await fixture()
  assert.equal((await f.request('/api/v1/access/exchange',{inviteCode:f.code,cloudConsentVersion:'cloud-v2',cloudConsentAccepted:false})).status,400)
  assert.equal((await f.send()).status,401)
  assert.equal((await f.request('',turn)).status,404);assert.equal(f.calls(),0)
})
test('真实 HTTP 合约：模型响应、固定怪兽、账目脱敏',async()=>{
  const f=await fixture(),token=(await f.exchange()).data.token,res=await f.send(token)
  assert.equal(res.meta.source,'model');assert.equal(res.data.monster.id,'M-008')
  const records=JSON.stringify(f.repo.snapshot())
  for(const forbidden of [token,f.code,'fake-key',turn.userMessage,res.data.reply]) assert.equal(records.includes(forbidden),false)
  const attempt=Object.entries(f.repo.snapshot()).find(([k])=>k.startsWith('model_attempts/'))[1]
  assert.equal(attempt.inputTokens,88);assert.equal(attempt.outputTokens,12)
})
test('并发争夺最后额度只有一次上游调用',async()=>{
  const f=await fixture({config:{globalDaily:1}}),token=(await f.exchange()).data.token
  const results=await Promise.all([f.send(token,'concurrent-request-01'),f.send(token,'concurrent-request-02')])
  assert.deepEqual(results.map(x=>x.status).sort(),[200,429]);assert.equal(f.calls(),1)
})
test('同 ID 重放和改负载不重复付费；新 handler 共用数据库不重置额度',async()=>{
  const f=await fixture({config:{globalDaily:1}}),token=(await f.exchange()).data.token
  await f.send(token)
  assert.equal((await f.send(token)).error.code,'REQUEST_ALREADY_FINISHED')
  assert.equal((await f.send(token,'request-id-00000001',{userMessage:'更改负载'})).error.code,'REQUEST_CONFLICT')
  const fresh=createHandler({repo:f.repo,config:f.config,now:()=>Date.UTC(2026,8,24,12),fetchImpl:()=>{throw new Error('must not call')}})
  const res=await fresh({httpMethod:'POST',path:'/api/v1/agent/turn',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({requestId:'after-restart-000001',turn})})
  assert.equal(res.statusCode,429);assert.equal(f.calls(),1)
})
test('同 ID 并发处理中被拒绝',async()=>{
  let release; const pending=new Promise(resolve=>{release=resolve})
  const f=await fixture({fetchImpl:async()=>{await pending;return modelResponse('慢慢来也可以。')}}),token=(await f.exchange()).data.token
  const first=f.send(token)
  while(f.calls()===0) await new Promise(resolve=>setImmediate(resolve))
  assert.equal((await f.send(token)).error.code,'REQUEST_IN_PROGRESS')
  release();await first;assert.equal(f.calls(),1)
})
test('邀请跨凭据共享额度，重试也计费',async()=>{
  const f=await fixture({inviteLimit:2,fetchImpl:async()=>new Response('{bad',{status:200})})
  const a=(await f.exchange()).data.token,b=(await f.exchange()).data.token
  assert.equal((await f.send(a)).meta.reason,'invalid_output');assert.equal(f.calls(),2)
  assert.equal((await f.send(b,'second-session-0001')).status,429);assert.equal(f.calls(),2)
})
test('额度不足时不进行第二次模型尝试',async()=>{
  const f=await fixture({config:{globalDaily:1},fetchImpl:async()=>{throw new Error('private provider error')}}),token=(await f.exchange()).data.token
  assert.equal((await f.send(token)).status,429);assert.equal(f.calls(),1)
})
test('撤销邀请、凭据和过期均即时拦截',async()=>{
  const f=await fixture(),token=(await f.exchange()).data.token
  await f.request('/api/v1/access/session',null,token,'DELETE');assert.equal((await f.send(token)).status,401)
  const token2=(await f.exchange()).data.token
  await f.repo.transaction(async tx=>tx.set('beta_invites',f.id,{...await tx.get('beta_invites',f.id),status:'revoked'}))
  assert.equal((await f.send(token2)).status,403)
  const g=await fixture(),expired=(await g.exchange()).data.token;g.tick(8*3600000)
  assert.equal((await g.send(expired)).error.code,'ACCESS_EXPIRED')
})
test('UTC 跨天重开日额度，短期凭据仍需有效',async()=>{
  const f=await fixture({config:{globalDaily:1,sessionMs:2*86400000}}),token=(await f.exchange()).data.token
  await f.send(token);f.tick(13*3600000)
  assert.equal((await f.send(token,'next-utc-day-000001')).status,200);assert.equal(f.calls(),2)
})
test('上下文隐藏危险词触发安全回应，超长/未知字段/终态请求拒绝',async()=>{
  const f=await fixture(),token=(await f.exchange()).data.token
  const safe=await f.send(token,'context-safety-0001',{slots:{targetOutcome:'我 不 想 活 了'}})
  assert.equal(safe.meta.source,'safety');assert.equal(safe.data.monster,undefined)
  for(const changes of [{userMessage:'x'.repeat(200)+'不想活了'},{extra:'unknown'},{phase:'running'},{slots:{energyLevel:'bad'}},{memoryContext:[{raw:'历史'}]}]) assert.equal((await f.send(token,'invalid-request-0001',changes)).status,400)
  assert.equal(f.calls(),0)
})
test('输出诊断或改变任务被拒绝，错误体不泄漏供应商细节',async()=>{
  for(const reply of ['你有焦虑症，需要吃药。','打开文档，计时10分钟。']) {
    const f=await fixture({fetchImpl:async()=>modelResponse(reply)}),token=(await f.exchange()).data.token
    const res=await f.send(token);assert.equal(res.meta.reason,'unsafe_output');assert.equal(res.data.reply.includes(reply),false);assert.equal(f.calls(),1)
  }
})
test('超时中断上游，最多两次；无 token 用量时不虚构零值',async()=>{
  let aborted=0
  const f=await fixture({config:{attemptMs:10,totalMs:100},fetchImpl:(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted++;reject(new Error('aborted'))}))})
  const token=(await f.exchange()).data.token,res=await f.send(token)
  assert.equal(res.meta.reason,'timeout');assert.equal(f.calls(),2);assert.equal(aborted,2)
  for(const [key,value] of Object.entries(f.repo.snapshot()).filter(([k])=>k.startsWith('model_attempts/'))) assert.equal('inputTokens' in value,false,key)
})
test('数据库故障默认关闭模型；客户端无法用 CORS 或伪造来源取得资格',async()=>{
  const f=await fixture({repo:{transaction:async()=>{throw new Error('private database error')}}})
  const res=await f.exchange();assert.equal(res.status,503);assert.equal(JSON.stringify(res).includes('private'),false)
  assert.equal((await f.request('/api/v1/status',null,null,'GET',{headers:{origin:'https://evil.example'}})).status,403);assert.equal(f.calls(),0)
})
test('无效邀请码也计兑换频率，客户端时间不影响窗口',async()=>{
  const f=await fixture({config:{exchangeMinute:1}})
  assert.equal((await f.request('/api/v1/access/exchange',{inviteCode:'invalid-'.repeat(5),cloudConsentVersion:'cloud-v2',cloudConsentAccepted:true})).status,403)
  assert.equal((await f.exchange()).status,429)
})
test('CloudBase 适配器事务回滚、仅冲突重试、提交结果正确',async()=>{
  let attempts=0,rollbacks=0
  const db={collection:c=>({doc:id=>`${c}/${id}`}),startTransaction:async()=>({get:async()=>({data:()=>null}),set:async()=>{},rollback:async()=>{rollbacks++},commit:async()=>{if(++attempts===1) throw {code:'DATABASE_TRANSACTION_CONFLICT'}}})}
  const repo=cloudRepository(db)
  assert.equal(await repo.transaction(async tx=>{assert.equal(await tx.get('x','y'),null);await tx.set('x','y',{a:1});return 42}),42)
  assert.equal(rollbacks,1);assert.equal(attempts,2)
  await assert.rejects(repo.transaction(()=>{throw new Error('business denial')}),/business denial/);assert.equal(attempts,2)
})
test('旧 runActionAgent 和 analyzeMood 即使配置模型也无付费旁路',async()=>{
  const old=global.fetch;let calls=0;global.fetch=async()=>{calls++;throw new Error('must not call')}
  try {
    assert.equal((await require('../runActionAgent').main(turn)).error.code,'ACCESS_DENIED')
    await require('../analyzeMood').main({inputText:'我想做作品集'})
    assert.equal(calls,0)
  } finally {global.fetch=old}
})

test('整体截止包含慢数据库，截止后不启动模型',async()=>{
  let calls=0
  const c={...loadConfig({}),envId:'x',secret:'x'.repeat(32),totalMs:5,origins:[]}
  const handler=createHandler({repo:{transaction:()=>new Promise(()=>{})},config:c,fetchImpl:()=>{calls++}})
  const result=await handler({httpMethod:'POST',path:'/api/v1/agent/turn',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:'deadline-request-001',turn})})
  assert.equal(result.statusCode,503);assert.equal(calls,0)
})

test('跨域预检返回空 204 和准确的许可来源',async()=>{
  const f=await fixture()
  const handler=createHandler({repo:f.repo,config:f.config})
  const response=await handler({httpMethod:'OPTIONS',path:'/api/v1/status',headers:{origin:'https://app.example'}})
  assert.equal(response.statusCode,204);assert.equal(response.body,'');assert.equal(response.headers['Access-Control-Allow-Origin'],'https://app.example')
})

const structured = patch => new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({
  version:2,risk:false,reply:'我们慢慢来。',...patch,
})}}]}),{status:200})
const understanding = {understandingVersion:2,userMessage:'我想整理书架，可这事总往后挪，只有两分钟。'}
const bookTask = {title:'整理一格书架',firstStep:'挑一本书架上放歪的书摆正。',completionCriterion:'书架上有一本书摆正了。',rationale:'从眼前的一本开始就好。'}
async function modelCase(patch,changes={}) {
  const f=await fixture({fetchImpl:async()=>structured(patch)})
  const token=(await f.exchange()).data.token
  const res=await f.send(token,undefined,{...understanding,...changes})
  return {res,calls:f.calls()}
}
test('P0 旧授权不能兑换，新合约不接收成段对话、跨会话记忆或多余控制字段', async()=>{
  const f=await fixture()
  assert.equal((await f.request('/api/v1/access/exchange',{inviteCode:f.code,cloudConsentVersion:'cloud-v1',cloudConsentAccepted:true})).status,400)
  const token=(await f.exchange()).data.token
  for (const delta of [{understandingVersion:3},{recentTurns:[{role:'user',content:'上一轮',createdAt:1,id:'ignored'}]},
    {memoryContext:[{}]},{slots:{signal:'unknown'}},{slots:{timeLimitSeconds:-1}},{previousStep:'不在纠正时'},{revision:3}]) {
    assert.equal((await f.send(token,undefined,{...understanding,...delta})).status,400)
  }
  assert.equal(f.calls(),0)
})
test('P0 一个结构化响应改变原因和动作，固定映射和时长由程序决定，模型只看最少上下文', async()=>{
  let seen
  const f=await fixture({fetchImpl:async(_url,options)=>{
    seen=JSON.parse(JSON.parse(options.body).messages[1].content)
    return structured({blocker:{code:'delay',evidence:'总往后挪'},facts:{goal:'整理书架',timeText:'两分钟'},task:bookTask})
  }})
  const token=(await f.exchange()).data.token
  const {data,meta}=await f.send(token,undefined,{...understanding,slots:{currentState:'不要上传旧的整句话'},revision:true,phase:'proposal',previousStep:'找一张纸。'})
  assert.equal(f.calls(),1)
  assert.equal(meta.source,'model')
  assert.equal(data.monster.id,'M-009')
  assert.equal(data.action.task.firstStep,bookTask.firstStep)
  assert.equal(data.action.task.durationSeconds,120)
  assert.equal(seen.previousStep,'找一张纸。')
  assert.deepEqual(Object.keys(seen).sort(),['phase','previousStep','revision','slots','userMessage','version'])
  assert.equal(JSON.stringify(seen).includes('上传旧'),false)
  assert.equal(JSON.stringify(f.repo.snapshot()).includes('书架'),false)
})
test('P0 补充语义目标、进展和卡点时，仍以明确否定、限制、时长和倾诉为准',async()=>{
  const first=await modelCase({facts:{goal:'老照片归档',progress:'已经整理好了'},blocker:{code:'delay',evidence:'总往后挪'}},
    {userMessage:'老照片归档，前面的已经整理好了，剩下总往后挪。'})
  assert.equal(first.res.data.slotPatch.targetOutcome,'老照片归档')
  assert.ok(first.res.data.slotPatch.progress)
  assert.equal(first.res.data.action.task.category,'review')
  const listen=await modelCase({task:bookTask},{userMessage:'只想倾诉，先别给建议。'})
  assert.equal(listen.res.data.phase,'listening')
  assert.equal(listen.res.data.action.task,undefined)
  const limited=await modelCase({task:bookTask},{userMessage:'我想整理书架，只有一分钟。'})
  assert.equal(limited.res.data.action.task.durationSeconds,30)
  assert.notEqual(limited.res.data.action.task.firstStep,bookTask.firstStep)
  const unrelated=await modelCase({task:bookTask},{userMessage:'我只想复习英语。'})
  assert.match(unrelated.res.data.action.task.firstStep,/单词/)
})
test('P0 只采纳必要的一道追问，不重复问已说清的内容',async()=>{
  const question={slot:'targetOutcome',text:'今天想推进哪件事？'}
  const ask=await modelCase({question},{userMessage:'我又拖延了'})
  assert.match(ask.res.data.reply,/今天想推进哪件事/)
  const answer=await modelCase({question},{phase:'clarifying',expectedSlot:'targetOutcome',userMessage:'我想洗碗，只有五分钟。',recentTurns:[{id:'last',role:'assistant',kind:'question',content:question.text,createdAt:0}]})
  assert.equal(answer.res.data.phase,'proposal')
  assert.doesNotMatch(answer.res.data.reply,/哪件事/)
})
test('P0 不采纳捏造证据、外部副作用、篡改时长或模型指定的怪兽，结构错误最多重试一次',async()=>{
  for(const invalid of [{blocker:{code:'judgement',evidence:'整理书架'}},{intent:{code:'care',evidence:'整理书架'}},{facts:{goal:'编造目标'}},{blocker:{code:'anxiety',evidence:'我很焦虑'}},{monster:'M-999'},
    {task:{...bookTask,durationSeconds:600}},{action:'start_timer'},{reply:'长'.repeat(61)}]){
    const {res,calls}=await modelCase(invalid)
    assert.equal(res.meta.reason,'invalid_output')
    assert.equal(calls,2)
  }
  for(const unsafe of [{extra:true,reply:'你必须马上转账。'},{task:{...bookTask,firstStep:'请把书架的照片发送给我。'}},{reply:'你这是焦虑症。'},{reply:'你必须立刻付费。'},{reply:'请点击 https://example.com'},{reply:'你老板刚刚拒绝了你。'}]){
    const {res,calls}=await modelCase(unsafe)
    assert.equal(res.meta.reason,'unsafe_output')
    assert.equal(calls,1)
  }
  const negated=await modelCase({blocker:{code:'busy',evidence:'没时间'}},{userMessage:'我不是没时间，我怕被评价，想写简历。'})
  assert.equal(negated.res.meta.source,'fallback')
  assert.equal(negated.res.data.monster.id,'M-011')
})
test('P0 风险只能升级，跳过和本地命中都不消耗模型尝试',async()=>{
  const risk=await modelCase({risk:true,reply:'不要展示任何自定义文案。'})
  assert.equal(risk.calls,1)
  assert.equal(risk.res.meta.source,'safety')
  assert.equal(risk.res.data.phase,'safety_handoff')
  assert.doesNotMatch(JSON.stringify(risk.res),/自定义文案|书架/)
  for(const userMessage of ['直接给我方案','想伤害自己','']){
    const {res,calls}=await modelCase({risk:false},{userMessage})
    assert.equal(calls,0)
    if(userMessage.includes('伤害')) assert.equal(res.meta.source,'safety')
  }
})
test('P0 上游超时不重发，格式错误可以恢复，两次尝试分别扣额',async()=>{
  const slow=await fixture({config:{attemptMs:8},fetchImpl:()=>new Promise(()=>{})})
  assert.equal((await slow.send((await slow.exchange()).data.token,undefined,understanding)).meta.reason,'timeout')
  assert.equal(slow.calls(),1)
  let n=0
  const f=await fixture({fetchImpl:async()=>++n===1 ? structured({extra:true}) : structured({task:bookTask})})
  const res=await f.send((await f.exchange()).data.token,undefined,understanding)
  assert.equal(res.meta.source,'model')
  assert.equal(f.calls(),2)
  assert.equal(Object.keys(f.repo.snapshot()).filter(k=>k.startsWith('model_attempts/')).length,2)
})
