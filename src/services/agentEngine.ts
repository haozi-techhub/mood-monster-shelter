import { fallbackResponse } from '../../cloudfunctions/shelterApi/agent.js'
import { validSlots } from '../../cloudfunctions/shelterApi/understanding.js'
import { makeTask, allowedDuration } from '../../cloudfunctions/shelterApi/actionRules.js'
import { monsters, type MonsterProfile } from '../data/monsters'
import { isHighRiskInput, safetyMessage } from '../utils/safety'
import type {
  AgentSession,
  AgentSlots,
  AgentTurnRequest,
  AgentTurnResponse,
  BlockReason,
  ConversationTurn,
  MicroTask,
  SlotKey,
  TaskAdjustmentReason,
} from '../types/agent'

const SLOT_ORDER: SlotKey[] = ['currentState', 'targetOutcome', 'primaryBlocker', 'energyLevel', 'availableMinutes']

const makeId = (prefix: string) => prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2,8)
export const createMicroTask = (
  monster: MonsterProfile | undefined, slots: Partial<AgentSlots>, kind: MicroTask['kind'] = 'action',
  level = 0, alternative = false, reason?: BlockReason,
): MicroTask => makeTask(monster, slots, kind, level, alternative, reason) as MicroTask

export const safetyResponse = (): AgentTurnResponse => ({
  phase: 'safety_handoff',
  reply: safetyMessage.body,
  slotPatch: {},
  missingSlots: [],
  confidence: 1,
  action: { type: 'safety_handoff', safety: safetyMessage },
  source: 'safety',
})

export const buildFallbackAgentResponse = (request: AgentTurnRequest): AgentTurnResponse =>
  fallbackResponse(request) as AgentTurnResponse

export const createConversationTurn = (
  role: ConversationTurn['role'],
  content: string,
  kind: ConversationTurn['kind'] = 'message',
): ConversationTurn => ({ id: makeId(role === 'user' ? 'U' : 'A'), role, content, kind, createdAt: Date.now() })

export const createAgentSession = (initialText = '', memoryEnabled = false): AgentSession => {
  const now = Date.now()
  return {
    id: makeId('SESSION'),
    phase: 'intake',
    slots: {},
    turns: initialText ? [createConversationTurn('user', initialText)] : [],
    clarificationCount: 0,
    rescopeCount: 0,
    feedbackCount: 0,
    taskAdjustments: [],
    memoryEnabled,
    createdAt: now,
    updatedAt: now,
  }
}

interface RestoredSession {
  session: AgentSession
  pending?: { message: string; forcePlan: boolean }
}

// The outgoing user turn is saved before the network response. Never replay it
// automatically: the provider may already have processed the previous request.
export const restoreActiveSession = (session: AgentSession): RestoredSession => {
  const { phase, task, action, expectedSlot, turns } = session
  const last = turns[turns.length - 1]
  if (phase === 'clarifying' && last?.role === 'assistant' && expectedSlot
    && action?.type === 'ask_slot' && action.slot === expectedSlot
    && Array.isArray(action.options) && action.options.length > 0
    && action.options.every(option => typeof option === 'string' && option.trim())) {
    return { session }
  }
  if (task && ['care', 'proposal', 'ready', 'running', 'checkin'].includes(phase)) {
    if (phase === 'running' && !session.timerEndsAt) {
      const started = session.timerStartedAt
      return { session: started
        ? { ...session, timerEndsAt: started + task.durationSeconds * 1000 }
        : { ...session, phase: 'ready' } }
    }
    return { session }
  }

  const message = last?.role === 'user' ? last.content : ''
  const resumeQuestion = phase === 'clarifying' && expectedSlot && message
  return {
    session: {
      ...session,
      phase: resumeQuestion ? 'clarifying' : session.revision ? 'proposal' : 'intake',
      expectedSlot: resumeQuestion ? expectedSlot : undefined,
      action: undefined,
      task: undefined,
      timerStartedAt: undefined,
      timerEndsAt: undefined,
    },
    pending: { message, forcePlan: message === '直接给我方案' },
  }
}

export const rescopeAgentTask = (session: AgentSession, reason: BlockReason): AgentSession => {
  const monster = monsters.find((item) => item.slug === session.monsterSlug)
  const nextLevel = Math.min(session.rescopeCount + 1, 2)
  const task = createMicroTask(monster, session.slots, 'action', nextLevel, false, reason)
  if (session.task) task.durationSeconds = Math.min(session.task.durationSeconds, task.durationSeconds) as MicroTask['durationSeconds']
  const now = Date.now()
  return {
    ...session,
    phase: 'ready',
    task,
    action: { type: 'rescope_task', task, reason },
    rescopeCount: nextLevel,
    feedbackCount: Math.min(session.feedbackCount + 1, 2),
    taskAdjustments: [
      ...(session.taskAdjustments || []),
      {
        id: makeId('ADJUSTMENT'),
        type: 'rescope',
        reason,
        ...(session.task ? { fromTask: session.task } : {}),
        toTask: task,
        createdAt: now,
      },
    ],
    blockReason: reason,
    timerStartedAt: undefined,
    timerEndsAt: undefined,
    updatedAt: now,
  }
}

export const createAlternativeAgentTask = (
  session: AgentSession,
  reason: TaskAdjustmentReason = 'requested_alternative',
  fromFeedback = false,
): AgentSession => {
  const monster = monsters.find((item) => item.slug === session.monsterSlug)
  const alternative = createMicroTask(monster, session.slots, 'action', session.rescopeCount, true)
  const task = alternative.firstStep === session.task?.firstStep
    ? createMicroTask(monster, session.slots, 'action', session.rescopeCount)
    : alternative
  if (session.task) task.durationSeconds = Math.min(session.task.durationSeconds, task.durationSeconds) as MicroTask['durationSeconds']
  const now = Date.now()
  return {
    ...session,
    phase: 'ready',
    task,
    action: { type: 'propose_task', task },
    taskAdjustments: [
      ...(session.taskAdjustments || []),
      {
        id: makeId('ADJUSTMENT'),
        type: 'alternative',
        reason,
        ...(session.task ? { fromTask: session.task } : {}),
        toTask: task,
        createdAt: now,
      },
    ],
    timerStartedAt: undefined,
    timerEndsAt: undefined,
    feedbackCount: fromFeedback ? Math.min(session.feedbackCount + 1, 2) : session.feedbackCount,
    updatedAt: now,
  }
}

export const switchTaskKind = (session: AgentSession, kind: MicroTask['kind']): AgentSession => {
  const monster = monsters.find((item) => item.slug === session.monsterSlug)
  const slots = { ...session.slots, intent:kind }
  const task = createMicroTask(monster, slots, kind, session.rescopeCount)
  return {
    ...session, slots,
    phase: kind === 'care' ? 'care' : 'ready',
    task,
    action: { type: kind === 'care' ? 'offer_care' : 'propose_task', task },
    timerStartedAt: undefined,
    timerEndsAt: undefined,
    updatedAt: Date.now(),
  }
}

export const selectTaskDuration = (session: AgentSession, seconds: MicroTask['durationSeconds']): AgentSession => {
  const prior = session.task
  if (!prior || prior.durationSeconds === seconds || !['proposal','ready','care'].includes(session.phase)) return session
  const limit = Math.min(session.slots.timeLimitSeconds ?? 600, session.rescopeCount === 2 ? 30 : session.rescopeCount ? 120 : 600, prior.kind === 'care' ? 120 : 600)
  if (![30,120,300,600].includes(seconds) || seconds > limit) return session
  const monster = monsters.find(m => m.slug === session.monsterSlug)
  const slots = { ...session.slots, availableMinutes: (seconds < 300 ? 2 : seconds === 300 ? 5 : 10) as 2 | 5 | 10 }
  const template = createMicroTask(monster, seconds === 30 ? {...slots,timeLimitSeconds:30} : slots, prior.kind, session.rescopeCount)
  const task = { ...(seconds < prior.durationSeconds || prior.durationSeconds === 30 ? template : prior), durationSeconds:seconds }
  return { ...session, slots, task, action:{type:prior.kind === 'care' ? 'offer_care' : 'propose_task',task}, updatedAt: Date.now() }
}

export const isValidAgentResponse = (value: unknown): value is AgentTurnResponse => {
  if (!value || typeof value !== 'object') return false
  const r = value as AgentTurnResponse
  const text = (v: unknown, max = 500): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
  if (!text(r.reply, 500) || !Number.isFinite(r.confidence) || r.confidence < 0 || r.confidence > 1 || !r.slotPatch || Array.isArray(r.slotPatch) || typeof r.slotPatch !== 'object' || !Array.isArray(r.missingSlots) || !r.missingSlots.every(s => SLOT_ORDER.includes(s)) || !r.action) return false
  if (!validSlots(r.slotPatch)) return false
  const a = r.action
  if (a.type === 'safety_handoff') return r.phase === 'safety_handoff' && !r.monster && Boolean(a.safety) && [a.safety.title,a.safety.body,a.safety.action].every(v => text(v))
  if (isHighRiskInput(JSON.stringify(r))) return false
  if (a.type === 'listen') return !r.monster && typeof a.finished === 'boolean' && r.phase === (a.finished ? 'listened' : 'listening')
  if (a.type === 'ask_slot') return r.phase === 'clarifying' && SLOT_ORDER.includes(a.slot) && r.missingSlots.includes(a.slot) && Array.isArray(a.options) && a.options.length > 0 && a.options.length <= 8 && a.options.every(v => text(v,80))
  if (a.type !== 'offer_care' && a.type !== 'propose_task') return false
  const task = a.task, monster = monsters.find(m => m.id === r.monster?.id)
  if (!task || (!r.monster && !r.fullSlots) || (r.monster && (!monster || monster.slug !== r.monster?.slug || monster.monsterName !== r.monster?.monsterName || monster.monsterType !== r.monster?.monsterType))) return false
  if (task.durationSeconds > allowedDuration(r.slotPatch,task.kind)) return false
  return (a.type === 'offer_care' ? r.phase === 'care' && task.kind === 'care' : r.phase === 'proposal' && task.kind === 'action') && r.missingSlots.length === 0 && [task.id,task.title,task.rationale,task.firstStep,task.completionCriterion].every(v => text(v)) && [30,120,300,600].includes(task.durationSeconds)
}
