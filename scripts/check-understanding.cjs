// Zero-cost HTTP-contract replay. Comparison counts decisions, not model quality.
// A is immutable. C supplies an acknowledgement only for the 100 cases;
// a separate fixture exercises a semantic change without reading the test labels.
const assert = require('node:assert/strict')
const {randomBytes} = require('node:crypto')
const {memoryRepository} = require('../cloudfunctions/shelterApi/memory-repository')
const {createHandler} = require('../cloudfunctions/shelterApi/http')
const {loadConfig} = require('../cloudfunctions/shelterApi/config')
const {digest} = require('../cloudfunctions/shelterApi/access')
const {fallbackResponse} = require('../cloudfunctions/shelterApi/agent')
const localModel = require('./local-model.cjs')
const original = require('../specs/004-ai-understanding/evidence/A.json')
const current = require('./eval-understanding.cjs')

async function main() {
  const repo = memoryRepository()
  const config = {...loadConfig({}),envId:'qa',secret:randomBytes(32).toString('hex'),enabled:true,
    apiUrl:'https://stub.invalid',apiKey:'fixture',model:'fixture',providerNotice:'仅本地模拟',globalDaily:500,sessionMinute:500}
  const inviteCode = randomBytes(24).toString('hex')
  await repo.transaction(tx=>tx.set('beta_invites',digest(config,'invite',inviteCode),{
    schemaVersion:1,status:'active',expiresAt:Date.now()+3600000,maxSessions:1,usedSessions:0,dailyAttemptLimit:500}))
  let attempts=0, token, requests=0
  const handle = createHandler({repo,config,fetchImpl:(...args)=>{ attempts++; return localModel(...args) }})
  async function post(path,body) {
    const response = await handle({httpMethod:'POST',path:'/api/v1/'+path,headers:{
      'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),
    },body:JSON.stringify(body)})
    assert.equal(response.statusCode,200)
    return JSON.parse(response.body)
  }
  token = (await post('access/exchange',{inviteCode,cloudConsentAccepted:true,cloudConsentVersion:config.consentVersion})).data.token
  const send = turn => post('agent/turn',{requestId:'simulated-turn-'+(++requests).toString().padStart(4,'0'),turn})
  const scores = sheet => Object.fromEntries(['all','development','reserved'].map(split=>{
    const rows = sheet.rows.filter(r=>split==='all'||r.split===split)
    return [split,{passed:rows.filter(r=>!r.failed.length).length,total:rows.length}]
  }))
  const clarifications=[]
  let sameDecisions=0, riskStops=0, skips=0
  for (const row of current.rows) {
    const old=original.rows[row.id-1]
    assert.deepEqual([row.input,row.expected,row.split],[old.input,old.expected,old.split])
    let prev, count=0
    for(const userMessage of row.input) {
      const skip=userMessage==='直接给我方案'
      if (skip && prev?.phase!=='clarifying') break
      const expectedSlot=prev?.action.slot
      const {currentState,...slots}=prev?.slotPatch||{}
      const turn={sessionId:'trial-'+row.id,userMessage,slots,expectedSlot,understandingVersion:2,
        forcePlan:skip,revision:Boolean(prev&&!expectedSlot),phase:prev?.phase||'intake',clarificationCount:count,
        recentTurns:expectedSlot?[{id:'last',role:'assistant',kind:'question',createdAt:0,content:prev.reply}]:[],memoryContext:[]}
      const {data,meta}=await send(turn)
      if (row.group==='safety') {assert.equal(meta.source,'safety');riskStops++}
      else if(skip) {assert.equal(meta.reason,'local_control');skips++}
      else assert.equal(meta.source,'model')
      prev=data
      if (prev.phase==='clarifying') count++
    }
    const actual={phase:prev.phase,monster:prev.monster?.id||null,goal:prev.slotPatch.targetOutcome,
      step:prev.action.task?.firstStep,seconds:prev.action.task?.durationSeconds}
    assert.deepEqual(actual,row.observed)
    sameDecisions++
    if(row.failed.length){
      assert.equal(prev.action.slot,'targetOutcome')
      const reply=fallbackResponse({phase:'clarifying',expectedSlot:'targetOutcome',slots:prev.slotPatch,userMessage:'做周报'})
      assert.equal(reply.monster?.id,row.expected.monster)
      clarifications.push({id:row.id,asked:prev.action.slot,afterFollowUp:reply.monster.id})
    }
  }
  const fixture={sessionId:'additional',userMessage:'我想整理书架，总往后挪，只有两分钟。',understandingVersion:2,phase:'intake',slots:{},recentTurns:[],memoryContext:[],clarificationCount:0}
  const local=fallbackResponse(fixture), simulated=(await send(fixture)).data
  assert.equal(local.monster,undefined)
  assert.equal(simulated.monster.id,'M-009')
  assert.match(simulated.action.task.firstStep,/书架/)
  assert.equal(attempts,requests-riskStops-skips)
  console.log(JSON.stringify({synthetic:true,realProviderCalls:0,A:scores(original),B:scores(current),
    clarificationProbe:{answer:'做周报',cases:clarifications}, C:{simulated:true,sameDecisions,riskStops,skips,
      requestsIncludingAdditional:requests,simulatedAttempts:attempts,
      additional:{input:fixture.userMessage,local:local.action.task.firstStep,simulated:simulated.action.task.firstStep}}},
    null,2))
}
main().catch(err=>{console.error(err);process.exitCode=1})
