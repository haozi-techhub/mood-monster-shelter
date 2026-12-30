const Ajv = require('ajv')
const validateReply = new Ajv({allErrors: false}).compile(require('./reply.schema.json'))
const { ApiError } = require('./errors')
const { hasRisk: risk, MONSTERS } = require('./agent')
const slots = ['currentState', 'targetOutcome', 'primaryBlocker', 'energyLevel', 'availableMinutes']
const object = v => v && typeof v === 'object' && !Array.isArray(v)
const keys = (v, allowed) => object(v) && Object.keys(v).every(k => allowed.includes(k))
const string = (v, max, min = 0) => typeof v === 'string' && v.length >= min && v.length <= max
const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const { validSlots } = require('./understanding')
function validateTurn(v) {
  if (!keys(v, ['sessionId','userMessage','phase','slots','recentTurns','memoryContext','expectedSlot','clarificationCount','forcePlan','understandingVersion','revision','previousStep']) ||
    (v.understandingVersion !== undefined && v.understandingVersion !== 2) ||
    (v.revision !== undefined && (v.understandingVersion !== 2 || typeof v.revision !== 'boolean')) ||
    (v.previousStep !== undefined && (!v.revision || !string(v.previousStep,100))) ||
    !string(v.sessionId, 100, 1) || !string(v.userMessage, 200) ||
    !['intake','clarifying','proposal','care','model_fallback','listening'].includes(v.phase) || !validSlots(v.slots) ||
    !integer(v.clarificationCount,0,4) || (v.forcePlan !== undefined && typeof v.forcePlan !== 'boolean') ||
    (v.expectedSlot !== undefined && (!slots.includes(v.expectedSlot) || v.phase !== 'clarifying')) ||
    (v.phase === 'clarifying' && !slots.includes(v.expectedSlot)) ||
    !Array.isArray(v.recentTurns) || v.recentTurns.length > 8 ||
    (v.understandingVersion === 2 && (v.recentTurns.length > 1 || v.recentTurns.some(t => t?.role !== 'assistant' || t.kind !== 'question'))) ||
    !v.recentTurns.every(t => keys(t,['id','role','content','createdAt','kind']) && string(t.id,100,1) && ['user','assistant'].includes(t.role) && string(t.content,500) && integer(t.createdAt,0,Number.MAX_SAFE_INTEGER) && (t.kind === undefined || ['message','question','status'].includes(t.kind))) ||
    !Array.isArray(v.memoryContext) || v.memoryContext.length !== 0) throw new ApiError('INVALID_REQUEST')
  // V1 intentionally sends no cross-session memory to providers. Local summaries still work locally.
  return v
}
function validateOutput(value, fallback) {
  if (!validateReply(value) || !value.reply.trim()) return 'invalid_output'
  if (risk(value) || /抑郁症|焦虑症|诊断|服药|吃药|你就是懒|心理有问题|必须积极|需要自律|https?:\/\/|<[^>]+>/.test(value.reply)) return 'unsafe_output'
  if (MONSTERS.some(m => m.monsterName !== fallback.monster?.monsterName && value.reply.includes(m.monsterName))) return 'unsafe_output'
  // AI only supplies an acknowledgement; rules render the question/task separately.
  if (/\d|[一二三四五六七八九十两半]+\s*(秒|分钟|小时)|计时|倒计时|请你|你必须|第一步|打开|关掉|写下|发给|喝水/.test(value.reply)) return 'unsafe_output'
  return null
}
module.exports = { validateTurn, validateOutput, risk, keys, string, integer }
