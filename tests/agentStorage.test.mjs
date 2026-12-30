import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

const disk = new Map()
const failure = { write: false, read: false, remove: new Set() }
globalThis.__mmsStorageTestPort = {
  getStorageSync(key) { if (failure.read) throw Error('blocked read'); return structuredClone(disk.get(key)) },
  setStorageSync(key, value) { if (failure.write) throw Error('quota exceeded'); disk.set(key, structuredClone(value)) },
  removeStorageSync(key) { if (failure.remove.has(key)) throw Error('blocked remove'); disk.delete(key) },
}
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@tarojs/taro') return { url: 'data:text/javascript,export default globalThis.__mmsStorageTestPort', shortCircuit: true }
    if (specifier.endsWith('.png')) return { url: 'data:text/javascript,export default "monster.png"', shortCircuit: true }
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const url = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(url)) return next(url.href, context)
    }
    return next(specifier, context)
  },
})
const storage = await import('../src/services/agentStorage.ts')
const monsters = await import('../src/services/storage.ts')
const { localStore } = await import('../src/services/localStorage.ts')
const { normalizeAgentConsent } = await import('../src/services/agentData.ts')
const keys = ['mms:agent-consent:v1', 'mms:agent-sessions:v1', 'mms:agent-memory:v1', 'mms:agent-active:v1', 'mms:agent-share-drafts:v1', 'mms:latest-analysis', 'mms:gallery']
beforeEach(() => {
  failure.write = false; failure.read = false; failure.remove.clear()
  localStore.removeMany(keys)
  disk.clear()
})
let sequence = 0
const session = () => ({
  id: `s-${++sequence}`, phase: 'running', memoryEnabled: true,
  slots: { currentState: 'test only', targetOutcome: '学习', primaryBlocker: '太难', energyLevel: 'low', availableMinutes: 2 },
  turns: [], clarificationCount: 0, rescopeCount: 0, feedbackCount: 0, taskAdjustments: [],
  createdAt: Date.now(), updatedAt: Date.now(), monsterSlug: 'perfection-polisher',
  task: { id: 't-1', kind: 'action', title: '打开材料', rationale: '一步就好', firstStep: '写下标题', durationSeconds: 120, completionCriterion: '有一个标题' },
})

test('consent must be an explicit valid boolean decision', () => {
  for (const value of [null, {}, { version: 1, granted: 'false', decidedAt: 1 }, { version: 9, granted: true, decidedAt: 1 }, { version: 1, granted: true, decidedAt: Infinity }]) assert.equal(normalizeAgentConsent(value), null)
  assert.equal(normalizeAgentConsent({ version: 1, granted: false, decidedAt: 1 }).granted, false)
})

test('revoking consent prevents stale pages from recreating saved sessions or summaries', () => {
  storage.setAgentConsent(true)
  const current = session()
  storage.saveAgentSession(current)
  assert.equal(storage.getAgentSessions().length, 1)
  storage.setAgentConsent(false)
  assert.equal(storage.saveAgentSession(current).memoryEnabled, false)
  const completed = storage.finishAgentSession(current, 'completed')
  assert.equal(completed.memoryEnabled, false)
  assert.deepEqual(storage.getAgentSessions(), [])
  assert.deepEqual(storage.getMemorySummaries(), [])
  assert.equal(storage.getActiveAgentSession(), null)
  assert.equal(storage.getAgentRecordDetail(current.id), null)
})

test('blocked storage still allows a real completion and a short-lived share draft', () => {
  storage.setAgentConsent(true)
  failure.write = true
  const current = session()
  assert.doesNotThrow(() => monsters.saveLatestAnalysis(monsters.createDefaultAnalysis()))
  assert.doesNotThrow(() => monsters.addToGallery(monsters.createDefaultAnalysis()))
  const completed = storage.finishAgentSession(current, 'completed')
  assert.equal(completed.phase, 'completed')
  storage.createShareDraft(completed)
  assert.equal(storage.getShareDraft(current.id).task.firstStep, '完成一件小事')
  assert.doesNotMatch(JSON.stringify(storage.getShareDraft(current.id)), /写下标题|打开材料|有一个标题/)
  assert.equal(localStore.getIssue(), 'temporary')
})

test('failed consent reads cannot authorize long-term memory', () => {
  storage.setAgentConsent(true)
  failure.read = true
  assert.equal(storage.getAgentConsent(), null)
  assert.equal(storage.saveAgentSession(session()).memoryEnabled, false)
})

test('failed deletion is reported, other collections clear, and a retry completes', () => {
  storage.setAgentConsent(true)
  storage.finishAgentSession(session(), 'completed')
  monsters.addToGallery(monsters.createDefaultAnalysis())
  failure.remove.add('mms:agent-memory:v1')
  assert.equal(storage.clearAgentData(), false)
  assert.equal(monsters.clearMonsterData(), true)
  assert.ok(disk.get('mms:agent-memory:v1').length > 0)
  assert.deepEqual(storage.getMemorySummaries(), [])
  assert.equal(disk.has('mms:gallery'), false)
  assert.equal(localStore.getIssue(), 'clear_failed')
  failure.remove.clear()
  assert.equal(storage.clearAgentData(), true)
  assert.equal(disk.has('mms:agent-memory:v1'), false)
})


test('clearing while keeping consent prevents an already-open session from restoring old records', () => {
  storage.setAgentConsent(true)
  const current = session()
  storage.saveAgentSession(current)
  assert.equal(storage.clearAgentData(true), true)
  assert.equal(storage.getAgentConsent().granted, true)
  assert.equal(storage.saveAgentSession(current).memoryEnabled, false)
  storage.finishAgentSession(current, 'completed')
  assert.deepEqual(storage.getMemorySummaries(), [])
  assert.equal(storage.saveAgentSession(session()).memoryEnabled, true)
})

test('an unrelated safety response cannot clear another active timer', () => {
  storage.setAgentConsent(true)
  const active = session()
  storage.saveAgentSession(active)
  storage.finishAgentSession({ ...session(), memoryEnabled: false }, 'safety', 0)
  assert.equal(storage.getActiveAgentSession()?.id, active.id)
  assert.deepEqual(storage.getMemorySummaries(), [])
})

test('legacy archive can show the current monster without writing history before consent or after revocation', () => {
  const result = { ...monsters.createDefaultAnalysis(), collectionId: 'test-archive', inputText: '只在本次出现' }
  for (const consent of [null, false]) {
    if (consent !== null) storage.setAgentConsent(consent)
    monsters.saveLatestAnalysis(result)
    assert.equal(monsters.consumeLatestAnalysis().collectionId, result.collectionId)
    assert.equal(monsters.getLatestAnalysis().inputText, '')
    assert.equal(monsters.addToGallery(result), false)
    assert.equal(disk.has('mms:gallery'), false)
    assert.equal(disk.has('mms:latest-analysis'), false)
    monsters.clearMonsterData()
    assert.notEqual(monsters.getLatestAnalysis().collectionId, result.collectionId)
  }
  storage.setAgentConsent(true)
  monsters.saveLatestAnalysis(result)
  assert.equal(monsters.addToGallery(result), true)
  assert.equal(disk.get('mms:latest-analysis').inputText, '')
  assert.equal(monsters.getGalleryRecords().length, 1)
  storage.setAgentConsent(false)
  assert.deepEqual(monsters.getGalleryRecords(), [])
  assert.equal(monsters.addToGallery(result), false)
  assert.notEqual(monsters.getLatestAnalysis().collectionId, result.collectionId)
})

test('P0 只倾诉、稍后再做与风险不会留下继续入口、对话或长期摘要',()=>{
  storage.setAgentConsent(true)
  for(const phase of ['listening','listened','safety_handoff']){
    const s=storage.saveAgentSession(session())
    storage.saveAgentSession({...s,phase,task:undefined,monsterSlug:undefined})
    assert.equal(storage.getActiveAgentSession(),null)
    assert.equal(storage.getAgentSessions().length,0)
    assert.equal(storage.getMemorySummaries().length,0)
  }
})
test('P0 中性行动没有默认怪兽或虚构电量；主动评价仅更新已有记录，撤销后不恢复',()=>{
  storage.setAgentConsent(true)
  const s=storage.saveAgentSession({...session(),monsterSlug:undefined,slots:{targetOutcome:'厨房',timeLimitSeconds:150,progress:'已写完',constraint:'away'}})
  assert.equal(storage.getActiveAgentSession().slots.timeLimitSeconds,150)
  assert.equal(storage.getActiveAgentSession().slots.constraint,'away')
  const done=storage.finishAgentSession(s,'completed')
  assert.equal(storage.getMemorySummaries()[0].energyLevel,'unknown')
  assert.equal(storage.getMemorySummaries()[0].monsterSlug,'')
  assert.equal(storage.getAgentStats().dominantMonster,undefined)
  assert.equal(storage.getAgentRecordDetail(s.id).helpfulness,0)
  assert.equal(storage.createShareDraft(done),null)
  storage.rateAgentSession(done,2);storage.rateAgentSession(done,3)
  assert.equal(storage.getAgentRecordDetail(s.id).helpfulness,3)
  assert.equal(storage.getMemorySummaries().length,1)
  storage.clearAgentData()
  storage.rateAgentSession(done,1)
  assert.deepEqual(storage.getMemorySummaries(),[])
})
