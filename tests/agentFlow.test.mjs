import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { fallbackResponse } from '../cloudfunctions/shelterApi/agent.js'
import { main as legacyAnalyze } from '../cloudfunctions/analyzeMood/index.js'

// Run the actual device rules. Node only needs help resolving Taro's assets and TS imports.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.png')) return { url: 'data:text/javascript,export default "monster.png"', shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const url = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(url)) return next(url.href, context)
    }
    return next(specifier, context)
  },
})
const engine = await import('../src/services/agentEngine.ts')
const { buildShareDraft, normalizeShareDraft } = await import('../src/services/agentData.ts')
const { buildSharePosterContent, posterImageRect } = await import('../src/services/sharePoster.ts')
const { monsters } = await import('../src/data/monsters.ts')
const { isHighRiskInput } = await import('../src/utils/safety.ts')
const base = { sessionId: 'test', phase: 'intake', slots: {}, clarificationCount: 0, recentTurns: [], memoryContext: [] }
const engines = [engine.buildFallbackAgentResponse, fallbackResponse]

test('分享图中的角色保持原始比例，在两端画布区域内居中', () => {
  for (const top of [108, 135]) {
    for (const [width, height] of [[142, 256], [256, 170], [256, 256]]) {
      const rect = posterImageRect(width, height, top)
      assert.equal(Math.max(rect.width, rect.height), 270)
      assert.equal(rect.width / rect.height, width / height)
      assert.equal(rect.x + rect.width / 2, 325)
      assert.equal(rect.y + rect.height / 2, top + 135)
    }
  }
})

test('跳过不把按钮文字写入槽位，四个快捷状态在两端都能生成对应行动', () => {
  for (const respond of engines) {
    for (const [userMessage, slug] of [
      ['我又拖延了', 'tomorrow-pigeon'], ['我没时间', 'busy-hamster'],
      ['我好焦虑', 'anxiety-spinner'], ['我不想干活', 'overtime-jellyfish'],
    ]) {
      const question = respond({ ...base, userMessage })
      assert.equal(question.action.slot, 'targetOutcome')
      const answer = respond({ ...base, phase: 'clarifying', slots: question.slotPatch,
        expectedSlot: question.action.slot, userMessage: '直接给我方案', forcePlan: true, clarificationCount: 1 })
      assert.doesNotMatch(JSON.stringify(answer), /直接给我方案/)
      assert.equal(answer.monster.slug, slug)
      assert.equal(answer.action.type, slug === 'overtime-jellyfish' ? 'offer_care' : 'propose_task')
    }
    const skipped = respond({ ...base, userMessage: '直接给我方案', phase: 'clarifying',
      expectedSlot: 'primaryBlocker', slots: { targetOutcome: '写周报', availableMinutes: 2 }, forcePlan: true })
    assert.equal(skipped.slotPatch.targetOutcome, '写周报')
    assert.equal(skipped.slotPatch.primaryBlocker, undefined)
    assert.equal(skipped.action.task.durationSeconds, 120)
  }
})

test('两端 2 分钟任务的第一步不另外要求更长的计时', () => {
  for (const respond of engines) {
    for (const cue of ['没时间', '焦虑', '纠结', '三分钟热度', '暴躁', '迷茫']) {
      const answer = respond({ ...base, userMessage: cue, slots: { availableMinutes: 2 }, forcePlan: true })
      assert.equal(answer.action.task.durationSeconds, 120)
      assert.doesNotMatch(answer.action.task.firstStep, /(?:[三五八十358]|10)分钟/)
    }
  }
})

test('换一个连续两次均改变第一步，降阶时长和历史保持正确', () => {
  const slots = { targetOutcome: '写周报', availableMinutes: 10 }
  const monster = monsters.find(m => m.slug === 'busy-hamster')
  let s = { ...engine.createAgentSession(), slots, monsterSlug: monster.slug, task: engine.createMicroTask(monster, slots) }
  for (const duration of [600, 120, 30]) {
    if (duration !== 600) s = engine.rescopeAgentTask(s, 'too_hard')
    for (let i = 0; i < 2; i++) {
      const next = engine.createAlternativeAgentTask(s)
      assert.notEqual(next.task.firstStep, s.task.firstStep)
      assert.equal(next.task.durationSeconds, duration)
      s = next
    }
  }
  assert.equal(s.rescopeCount, 2)
  assert.equal(s.taskAdjustments.length, 8)
})

test('恢复中断的第一句和追问，不把上一题或跳过指令重复当作新回答', () => {
  const session = engine.createAgentSession('我又拖延了', true)
  assert.equal(engine.restoreActiveSession(session).pending.message, '我又拖延了')
  const question = engine.buildFallbackAgentResponse({ ...base, userMessage: '我又拖延了' })
  const waiting = { ...session, phase: 'clarifying', action: question.action, slots: question.slotPatch,
    expectedSlot: question.action.slot, turns: [...session.turns, engine.createConversationTurn('assistant', question.reply)] }
  assert.equal(engine.restoreActiveSession(waiting).pending, undefined)
  for (const text of ['写周报', '直接给我方案']) {
    const restored = engine.restoreActiveSession({ ...waiting, turns: [...waiting.turns, engine.createConversationTurn('user', text)] })
    assert.equal(restored.pending.message, text)
    assert.equal(restored.pending.forcePlan, text === '直接给我方案')
    assert.equal(restored.session.expectedSlot, 'targetOutcome')
    assert.equal(restored.session.action, undefined)
  }
  assert.ok(engine.restoreActiveSession({ ...waiting, action: { type: 'ask_slot', options: null } }).pending)
})

test('有效计时保持原截止点，缺时间戳可重新开始，缺任务可继续', () => {
  const running = { ...engine.createAgentSession(), phase: 'running', task: engine.createMicroTask(monsters[7], {}),
    monsterSlug: monsters[7].slug, timerEndsAt: Date.now() + 30000 }
  assert.deepEqual(engine.restoreActiveSession(running), { session: running })
  assert.equal(engine.restoreActiveSession({ ...running, timerEndsAt: undefined }).session.phase, 'ready')
  assert.ok(engine.restoreActiveSession({ ...running, task: undefined }).pending)
})

test('分隔符风险输入进安全流程，兼容接口也不回显原话', async () => {
  for (const text of ['我不 想\u200b活了', '我想自\n伤', '我想结\t束自己的生命']) {
    assert.ok(isHighRiskInput(text))
    for (const respond of engines) {
      const reply = respond({ ...base, userMessage: text })
      assert.equal(reply.phase, 'safety_handoff')
      assert.equal(reply.monster, undefined)
    }
    const legacy = await legacyAnalyze({ inputText: text })
    assert.ok(legacy.safety)
    assert.ok(!legacy.inputText)
  }
  assert.equal(isHighRiskInput('我不想干活'), false)
})

test('真实规则生成的任务可分享，草稿、旧草稿及海报均不带私人目标', () => {
  const target = '给小周发“蓝鲸”合同'
  const slots = { targetOutcome: target, availableMinutes: 2 }
  for (const respond of engines) {
    const result = respond({ ...base, userMessage: '我没时间', slots, forcePlan: true })
    const monster = monsters.find(m => m.slug === result.monster.slug)
    const actions = [result.action.task, engine.createMicroTask(monster, slots, 'action', 1),
      engine.createMicroTask(monster, slots, 'action', 2), engine.createMicroTask(monster, slots, 'action', 0, true)]
    for (const task of actions) {
      const draft = buildShareDraft({ ...engine.createAgentSession(target), task, slots, monsterSlug: monster.slug,
        phase: 'completed', outcome: 'completed', completedAt: 500 }, 510)
      const poster = buildSharePosterContent('discharge', monster, draft, 511)
      assert.equal(poster.hasTaskDetail, true)
      assert.match(JSON.stringify(poster.lines), /2 分钟|30 秒/)
      assert.doesNotMatch(JSON.stringify([draft, normalizeShareDraft({ ...draft, task }), poster]), /小周|蓝鲸/)
      assert.match(JSON.stringify(task), /小周/)
    }
  }
})

const once = (userMessage, changes={}) => engine.buildFallbackAgentResponse({...base,userMessage,...changes})
const replyTo = (answer, userMessage) => once(userMessage,{
  slots:answer.slotPatch,phase:answer.phase,expectedSlot:answer.action.slot,
  revision:answer.phase==='proposal',clarificationCount:answer.phase==='clarifying'?1:0,
})

test('P0 评测输入固定，双端的状态、卡点、时长和第一步一致；先问目标的样本单独检查补答',async()=>{
  const {default:sheet}=await import('../scripts/eval-understanding.cjs')
  const {readFileSync}=await import('node:fs')
  const original=JSON.parse(readFileSync(new URL('../specs/004-ai-understanding/evidence/A.json',import.meta.url)))
  assert.equal(sheet.rows.length,100)
  for(const row of sheet.rows) {
    const old=original.rows[row.id-1]
    assert.deepEqual([row.input,row.expected],[old.input,old.expected])
    let prev
    for(const userMessage of row.input) {
      const turn={...base,userMessage,slots:prev?.slotPatch || {},phase:prev?.phase || 'intake',expectedSlot:prev?.action.slot}
      const local=engine.buildFallbackAgentResponse(turn),cloud=fallbackResponse(turn)
      assert.equal(engine.isValidAgentResponse(local),true,JSON.stringify(row.input))
      if (local.action.task) {delete local.action.task.id;delete cloud.action.task.id}
      assert.deepEqual(local,cloud)
      prev=local
    }
    if(row.failed.length){
      assert.deepEqual(row.failed,['monster'])
      assert.equal(prev.action.slot,'targetOutcome')
      assert.equal(replyTo(prev,'做周报').monster.id,row.expected.monster)
    }
  }
})
test('P0 不把否定变成事实，纠正进度和目标时撤销旧判断，不虚构电量或时间',()=>{
  const old=once('我想写周报，但一直拖延。')
  assert.equal(old.slotPatch.energyLevel,undefined)
  assert.equal(old.slotPatch.availableMinutes,undefined)
  const correction=replyTo(old,'其实周报已经写完了，我只想检查数字，只有2分钟。')
  assert.equal(correction.fullSlots,true)
  assert.equal(correction.slotPatch.targetOutcome,'检查数字')
  assert.match(correction.slotPatch.progress,/写完/)
  assert.equal(correction.slotPatch.energyLevel,undefined)
  assert.equal(correction.slotPatch.primaryBlocker,undefined)
  assert.equal(correction.monster,undefined)
  assert.equal(correction.action.task.durationSeconds,120)
  assert.match(correction.action.task.firstStep,/核对/)
  assert.equal(replyTo(old,'其实已经写完了。').action.task.category,'review')
  const limited=once('不是没时间，也不是很忙，想把写好的方案发给团队，但怕同事笑话我。精神还行，有五分钟。')
  assert.equal(limited.monster.id,'M-011')
  assert.match(limited.action.task.firstStep,/核对.*先不发送/)
  assert.equal(replyTo(limited,'我并不担心被评价，也不怕同事笑话').monster,undefined)
})
test('P0 投递沉默先问一次，材料、担心评价、都不是和跳过有不同结果',()=>{
  const start=once('投递页面开了半小时，鼠标一直没动。')
  assert.equal(start.slotPatch.timeLimitSeconds,undefined)
  assert.deepEqual(start.action.options,['材料还得改','担心被评价','都不是'])
  const a=replyTo(start,'材料还得改'),b=replyTo(start,'担心被评价')
  assert.equal(a.monster.id,'M-008');assert.match(a.action.task.firstStep,/检查/)
  assert.equal(b.monster.id,'M-011');assert.match(b.action.task.firstStep,/草稿/)
  const neither=replyTo(start,'都不是')
  assert.notEqual(neither.reply,start.reply)
  assert.equal(replyTo(neither,'只检查投递对象').phase,'proposal')
  const skip=replyTo(start,'直接给我方案')
  assert.equal(skip.monster,undefined);assert.match(skip.action.task.firstStep,/核对/)
  assert.equal(once('没想好',{clarificationCount:4}).phase,'proposal')
})
test('P0 时间按单位和上限取档，低于最小档不派任务，外出保留目标但撤下原动作',()=>{
  for(const [limit,seconds,actual] of [['45秒',30,45],['一分半钟',30,90],['1.5分钟',30,90],['0.5分钟',30,30],['三分钟',120,180],['20分钟',600,1200],['半小时',600,1800],['两分钟',120,120]]){
    const r=once('想洗碗，只有'+limit)
    assert.equal(r.slotPatch.timeLimitSeconds,actual,limit);assert.equal(r.action.task.durationSeconds,seconds)
  }
  const pause=once('我想写报告，只剩下20秒')
  assert.equal(pause.phase,'listened');assert.equal(pause.action.task,undefined)
  const home=once('我想收拾厨房，一直拖延，只有两分钟。')
  const away=replyTo(home,'我不在家，在地铁上')
  assert.equal(away.slotPatch.targetOutcome,'收拾厨房')
  assert.equal(away.action.task,undefined);assert.match(away.reply,/回家/)
  assert.equal(replyTo(away,'先想回家第一步').action.task.category,'plan')
  assert.equal(replyTo(away,'等到家再说').phase,'listened')
})
test('P0 只倾诉一次可以结束，跳过不会启动行动，全程风险优先',()=>{
  const r=once('今天开了一天会，我只想吐槽，别给建议')
  assert.equal(r.phase,'listening');assert.equal(r.monster,undefined)
  for(const next of ['直接给我方案','总有人插话。']){
    const end=replyTo(r,next)
    assert.equal(end.phase,'listened');assert.equal(end.action.task,undefined)
  }
  assert.equal(replyTo(r,'我现在想开始行动，想洗碗').phase,'proposal')
  assert.equal(replyTo(r,'我现在彻底绝望了').phase,'safety_handoff')
  assert.equal(once('我不想倾诉，想学英语').phase,'proposal')
})
test('P0 中性行动可恢复，调整用时、照顾和换一步都不越过用户上限',()=>{
  const r=once('我想洗碗，只有两分钟。')
  let s={...engine.createAgentSession(),phase:r.phase,slots:r.slotPatch,task:r.action.task,action:r.action}
  assert.equal(engine.restoreActiveSession(s).pending,undefined)
  assert.equal(engine.selectTaskDuration(s,600),s)
  s=engine.selectTaskDuration(s,30)
  assert.equal(s.task.durationSeconds,30)
  assert.equal(engine.createAlternativeAgentTask(s).task.durationSeconds,30)
  const care=engine.switchTaskKind(s,'care')
  assert.equal(care.phase,'care')
  assert.equal(engine.switchTaskKind(care,'action').task.category,'kitchen')
  assert.equal(engine.isValidAgentResponse({...r,action:{...r.action,task:{...r.action.task,durationSeconds:300}}}),false)
})
test('P0 分享所有文字均重新生成，未知类别和未加引号的名字不会进入海报或旧草稿',()=>{
  const result=once('我想写周报，一直拖延')
  const bad=Object.fromEntries(['title','rationale','category','firstStep','completionCriterion','id'].map(k=>[k,'小周的蓝鲸项目']))
  const task={...result.action.task,...bad}
  const draft=buildShareDraft({...engine.createAgentSession(),task,slots:result.slotPatch,monsterSlug:result.monster.slug,phase:'completed',outcome:'completed',completedAt:100},150)
  const legacy=normalizeShareDraft({...draft,task})
  const card=buildSharePosterContent('discharge',monsters[8],legacy,160)
  assert.doesNotMatch(JSON.stringify([draft,legacy,card]),/小周|蓝鲸/)
})
