import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
process.env.TARO_APP_API_BASE_URL='http://127.0.0.1:10087'
const requests=[]
let respond=async options=>({statusCode:200,data:options.url.endsWith('/exchange')?{ok:true,data:{token:'a'.repeat(64),expiresAt:Date.now()+3600000}}:{ok:true}})
globalThis.__mmsCloudTest={request:async options=>{requests.push(options);return respond(options)},getStorageSync(){throw Error('cloud token must not read storage')},setStorageSync(){throw Error('cloud token must not write storage')}}
registerHooks({resolve(specifier,context,next){
  if(specifier==='@tarojs/taro')return{url:'data:text/javascript,export default globalThis.__mmsCloudTest',shortCircuit:true}
  if(specifier.endsWith('.png'))return{url:'data:text/javascript,export default "monster.png"',shortCircuit:true}
  if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')){const url=new URL(specifier+'.ts',context.parentURL);if(existsSync(url))return next(url.href,context)}
  return next(specifier,context)
}})
const cloud=await import('../src/services/cloudAccess.ts')
const {runAgentTurn}=await import('../src/services/agentApi.ts')
const {buildFallbackAgentResponse,isValidAgentResponse}=await import('../src/services/agentEngine.ts')
const turn={sessionId:'unit',userMessage:'我想做作品集，但担心做不好，还有点劲，给我5分钟。',phase:'intake',slots:{},recentTurns:[],memoryContext:[],clarificationCount:0}
const activate=async()=>{respond=async()=>({statusCode:200,data:{ok:true,data:{token:'a'.repeat(64),expiresAt:Date.now()+3600000}}});await cloud.activateCloud('test-invite','cloud-v2')}
afterEach(()=>{cloud.useLocalMode();requests.length=0})
test('默认本地无需网络，强制本地继续也不调用网络',async()=>{
  assert.equal((await runAgentTurn(turn)).source,'local');assert.equal(requests.length,0)
  await activate();requests.length=0
  assert.equal((await runAgentTurn(turn,true)).source,'local');assert.equal(requests.length,0)
})
test('独立云授权、只用内存凭据，出站剔除跨会话记忆与 UI 来源字段',async()=>{
  await activate()
  assert.equal(requests[0].data.cloudConsentAccepted,true)
  respond=async options=>({statusCode:200,data:{ok:true,data:buildFallbackAgentResponse(turn),meta:{requestId:options.data.requestId,source:'model'}}})
  const result=await runAgentTurn({...turn,recentTurns:[{id:'1',role:'assistant',content:'当前回复',createdAt:Date.now(),source:'local'}],memoryContext:[{sessionId:'private-history'}]})
  assert.equal(result.source,'model')
  const sent=requests.at(-1);assert.deepEqual(sent.data.turn.memoryContext,[]);assert.deepEqual(sent.data.turn.recentTurns,[]);assert.equal(sent.data.turn.understandingVersion,2)
  assert.equal(sent.header.Authorization,`Bearer ${'a'.repeat(64)}`);assert.equal(sent.timeout,25000)
})
test('服务端降级、限额和坏结构不会伪装成模型成功，也不会自动重试',async()=>{
  await activate();let calls=0
  respond=async options=>{calls++;return{statusCode:200,data:{ok:true,data:buildFallbackAgentResponse(turn),meta:{requestId:options.data.requestId,source:'fallback',reason:'timeout'}}}}
  await assert.rejects(runAgentTurn(turn),/超时/);assert.equal(calls,1)
  respond=async()=>({statusCode:429,data:{ok:false,error:{code:'RATE_LIMITED',retryAfterSeconds:30}}})
  await assert.rejects(runAgentTurn(turn),/额度/)
  respond=async options=>({statusCode:200,data:{ok:true,data:{phase:'proposal',action:{type:'propose_task'}},meta:{requestId:options.data.requestId,source:'model'}}})
  await assert.rejects(runAgentTurn(turn),/格式/)
})
test('退出时立即清除访问，即使撤销失败；迟到响应不覆盖本地选择',async()=>{
  await activate();let release
  respond=options=>new Promise(resolve=>{release=()=>resolve({statusCode:200,data:{ok:true,data:buildFallbackAgentResponse(turn),meta:{requestId:options.data.requestId,source:'model'}}})})
  const pending=runAgentTurn(turn);cloud.useLocalMode();release()
  await assert.rejects(pending,/切换/)
  await activate();respond=async()=>{throw Error('offline')}
  await assert.rejects(cloud.deactivateCloud());assert.equal(cloud.cloudAccess.getSnapshot().token,'')
})
test('高风险上下文不发送云端，严格响应校验拒绝未知怪兽和任务结构',async()=>{
  await activate();requests.length=0
  assert.equal((await runAgentTurn({...turn,slots:{currentState:'不 想 活 了'}})).source,'safety');assert.equal(requests.length,0)
  const valid=buildFallbackAgentResponse(turn);assert.equal(isValidAgentResponse(valid),true)
  assert.equal(isValidAgentResponse({...valid,monster:{...valid.monster,id:'unknown'}}),false)
  assert.equal(isValidAgentResponse({...valid,action:{type:'propose_task',task:{}}}),false)
})

test('换行、制表符和零宽字符分隔的风险信息不会出站', async () => {
  await activate()
  requests.length = 0
  for (const changes of [
    { userMessage: '我想自\n伤' },
    { slots: { currentState: '我不\t想\u200b活了' } },
    { recentTurns: [{ role: 'user', content: '我想结束自己\n的生命' }] },
  ]) {
    assert.equal((await runAgentTurn({ ...turn, ...changes })).source, 'safety')
  }
  assert.equal(requests.length, 0)
})

test('P0 纯按钮和空输入不上云，追问只带必要问题和结构化线索，旧授权被拒绝',async()=>{
  await assert.rejects(cloud.activateCloud('test-invite','cloud-v1'))
  await activate();requests.length=0
  for(const userMessage of ['','直接给我方案'])assert.equal((await runAgentTurn({...turn,userMessage})).source,'local')
  assert.equal(requests.length,0)
  respond=async options=>({statusCode:200,data:{ok:true,data:buildFallbackAgentResponse(turn),meta:{requestId:options.data.requestId,source:'model'}}})
  await runAgentTurn({...turn,phase:'clarifying',expectedSlot:'targetOutcome',slots:{currentState:'以前的原话',signal:'delay'},recentTurns:[
    {role:'user',content:'以前的原话'},{role:'assistant',kind:'question',content:'以前的问题'},
    {role:'assistant',kind:'question',content:'想推进哪件事？',source:'model'},{role:'user',content:'刚才的回答'}]})
  const data=requests.at(-1).data.turn
  assert.doesNotMatch(JSON.stringify(data),/以前|刚才的回答|source/)
  assert.equal(data.recentTurns.length,1);assert.equal(data.recentTurns[0].content,'想推进哪件事？')
})
