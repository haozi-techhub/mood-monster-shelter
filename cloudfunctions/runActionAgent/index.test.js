const assert = require('node:assert/strict')
const test = require('node:test')

const _test = require('../shelterApi/agent')

const base = {
  sessionId: 'TEST',
  phase: 'intake',
  slots: {},
  recentTurns: [],
  memoryContext: [],
  clarificationCount: 0,
}

test('完整输入直接生成固定怪兽的行动任务', () => {
  const response = _test.fallbackResponse({
    ...base,
    userMessage: '我想做作品集，但一直担心做不好，今天还有点劲，给我5分钟。',
  })
  assert.equal(response.phase, 'proposal')
  assert.equal(response.monster.monsterName, '完美主义打磨怪')
  assert.equal(response.action.type, 'propose_task')
  assert.equal(response.action.task.durationSeconds, 300)
})

test('模糊输入一次只追问一个缺失槽位', () => {
  const response = _test.fallbackResponse({ ...base, userMessage: '我很烦' })
  assert.equal(response.phase, 'clarifying')
  assert.equal(response.action.type, 'ask_slot')
  assert.equal(response.action.slot, 'targetOutcome')
  assert.ok(response.missingSlots.length > 0)
})

test('达到四轮或主动跳过时使用安全默认值', () => {
  const response = _test.fallbackResponse({ ...base, userMessage: '直接给我方案', clarificationCount: 4 })
  assert.notEqual(response.phase, 'clarifying')
  assert.equal(response.missingSlots.length, 0)
})

test('情绪怪兽先进入照顾路径', () => {
  const response = _test.fallbackResponse({
    ...base,
    userMessage: '我加班很累，想先平静一下，现在低电量，只能给2分钟。',
  })
  assert.equal(response.phase, 'care')
  assert.equal(response.monster.monsterName, '加班水母怪')
  assert.equal(response.action.type, 'offer_care')
})

test('任意轮次高风险输入立即停止娱乐化流程', () => {
  const response = _test.fallbackResponse({ ...base, phase: 'clarifying', userMessage: '我不想活了' })
  assert.equal(response.phase, 'safety_handoff')
  assert.equal(response.action.type, 'safety_handoff')
  assert.equal(response.monster, undefined)
})

test('怪兽匹配不能生成规则表外名称', () => {
  const monster = _test.pickMonster({ currentState: '我总说明天再做', targetOutcome: '开始学习', primaryBlocker: '一直拖延' })
  assert.equal(monster.monsterName, '明日鸽子怪')
})
