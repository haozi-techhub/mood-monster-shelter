import { explicitIntent } from '../../../cloudfunctions/shelterApi/understanding.js'
import { Button, Image, Text, Textarea, View } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import shelterGuide from '../../assets/monsters/shelter-guide.png'
import { CloudTurnNotice, sourceLabels } from '../../components/CloudTurnNotice'
import { TaskChoices, TaskRating, TurnEditor } from '../../components/AgentChoices'
import { Decorations } from '../../components/Decorations'
import { PageHeader } from '../../components/PageHeader'
import { findMonsterBySlug } from '../../data/monsters'
import { localStore } from '../../services/localStorage'
import { runAgentTurn } from '../../services/agentApi'
import { shouldPersistCrossSessionArtifacts } from '../../services/agentData'
import {
  createAgentSession,
  createAlternativeAgentTask,
  createConversationTurn,
  selectTaskDuration,
  switchTaskKind,
  rescopeAgentTask,
  restoreActiveSession,
} from '../../services/agentEngine'
import {
  createShareDraft,
  finishAgentSession,
  getActiveAgentSession,
  getAgentConsent,
  rateAgentSession,
  saveAgentSession,
  setAgentConsent,
} from '../../services/agentStorage'
import { trackAgentEvent } from '../../services/analytics'
import { addToGallery, saveLatestAnalysis } from '../../services/storage'
import { isHighRiskInput, safetyMessage } from '../../utils/safety'
import { useDesktop } from '../../utils/useDesktop'
import { consumeAgentEntry } from '../../services/agentEntry'
import type {
  AgentConsent,
  AgentSession,
  AgentTurnResponse,
  BlockReason,
  SessionOutcome,
  TaskAdjustmentReason,
} from '../../types/agent'
import './index.less'

const DesktopAgent: typeof import('../../desktop/Agent').DesktopAgent | null = process.env.TARO_ENV === 'h5' ? require('../../desktop/Agent').DesktopAgent : null

const phaseLabels: Partial<Record<AgentSession['phase'], string>> = {
  intake: '正在听你说',
  listening: '我在听',
  listened: '今天先到这里',
  clarifying: '补齐行动线索',
  care: '先照顾小怪兽',
  proposal: '生成微行动',
  ready: '等待你开始',
  running: '行动进行中',
  checkin: '收容员回访',
  completed: '本次收容完成',
  abandoned: '今天先到这里',
  safety_handoff: '安全回应',
}

const decodeParam = (value = '') => {
  try { return decodeURIComponent(value) } catch { return value }
}

const formatTime = (seconds: number) => {
  const safe = Math.max(0, seconds)
  const minutes = Math.floor(safe / 60).toString().padStart(2, '0')
  const rest = (safe % 60).toString().padStart(2, '0')
  return `${minutes}:${rest}`
}

const formatDurationLabel = (seconds: number) => seconds < 60 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分钟`

export default function AgentPage() {
  const desktop = useDesktop()
  const storageIssue = useSyncExternalStore(localStore.subscribe, localStore.getIssue, localStore.getIssue)
  const router = useRouter()
  const entry = useMemo(() => consumeAgentEntry() || decodeParam(router.params.text), [router.params.text])
  const initialRisk = router.params.safety === '1' || isHighRiskInput(entry)
  const initialText = entry.trim().slice(0, 200)
  const [consent, setConsentState] = useState<AgentConsent | null>(() => getAgentConsent())
  const [session, setSession] = useState<AgentSession | null>(null)
  const [draft, setDraft] = useState('')
  const [cloudError, setCloudError] = useState('')
  const failedTurn = useRef<{base: AgentSession; message: string; forcePlan: boolean} | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [expanded,setExpanded] = useState(false)
  const [matched,setMatched] = useState(false)
  const [rating,setRating] = useState(0)
  const [busy, setBusy] = useState(false)
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const initialized = useRef(false)
  const requestSequence = useRef(0)
  const requesting = useRef(false)
  useEffect(() => () => { requestSequence.current += 1 }, [])

  const persist = (next: AgentSession) => {
    const saved = saveAgentSession(next)
    setSession(saved)
    return saved
  }

  const enterSafety = (base: AgentSession, detectedPhase = base.phase) => {
    const safeSession: AgentSession = {
      ...base,
      phase: 'safety_handoff',
      task: undefined, monsterSlug: undefined, turns: [], slots: {}, taskAdjustments: [],
      previousStep: undefined, revision: undefined, timerStartedAt: undefined, timerEndsAt: undefined,
      action: { type: 'safety_handoff', safety: safetyMessage },
      safety: safetyMessage,
      updatedAt: Date.now(),
    }
    trackAgentEvent('safety_handoff', { phase: detectedPhase })
    const finished = finishAgentSession(safeSession, 'safety', 0)
    setDraft('')
    setSession(finished)
    return finished
  }

  const applyResponse = (base: AgentSession, response: AgentTurnResponse) => {
    const task = response.action.type === 'offer_care' || response.action.type === 'propose_task' || response.action.type === 'rescope_task'
      ? response.action.task
      : undefined
    const next: AgentSession = {
      ...base,
      phase: response.phase,
      slots: response.fullSlots ? response.slotPatch : { ...base.slots, ...response.slotPatch },
      revision: undefined, previousStep: undefined,
      expectedSlot: response.action.type === 'ask_slot' ? response.action.slot : undefined,
      clarificationCount: response.action.type === 'ask_slot' ? base.clarificationCount + 1 : base.clarificationCount,
      monsterSlug: response.monster?.slug,
      task,
      action: response.action,
      turns: [...base.turns, { ...createConversationTurn('assistant', response.reply, response.action.type === 'ask_slot' ? 'question' : 'message'), source: response.source }],
      updatedAt: Date.now(),
      safety: response.action.type === 'safety_handoff' ? response.action.safety : undefined,
    }

    if (response.action.type === 'safety_handoff') {
      enterSafety(next, base.phase)
      return
    }

    if (response.action.type === 'propose_task' || response.action.type === 'offer_care') {
      trackAgentEvent('task_proposed', { kind: response.action.task.kind, seconds: response.action.task.durationSeconds })
    }
    persist(next)
  }

  const requestTurn = async (base: AgentSession, message: string, forcePlan = false, localOnly = false) => {
    if (requesting.current) return
    requesting.current = true
    const sequence = ++requestSequence.current
    failedTurn.current = {base, message, forcePlan}
    setBusy(true)
    setWaiting(false)
    const waitTimer = setTimeout(() => {
      if (sequence === requestSequence.current) setWaiting(true)
    },5000)
    setCloudError('')
    try {
      const response = await runAgentTurn({
        sessionId: base.id,
        userMessage: message,
        phase: base.phase,
        slots: base.slots,
        recentTurns: base.turns.slice(-8),
        memoryContext: [],
        revision: base.revision, previousStep: base.previousStep,
        expectedSlot: base.expectedSlot,
        clarificationCount: base.clarificationCount,
        forcePlan,
      }, localOnly)
      if (sequence === requestSequence.current) { failedTurn.current = null; applyResponse(base, response) }
    } catch (error) {
      if (sequence === requestSequence.current) {
        failedTurn.current = { base, message, forcePlan }
        setCloudError(error instanceof Error ? error.message : '云端暂时不可用，请用基础模式继续。')
      }
    } finally {
      clearTimeout(waitTimer)
      if (sequence === requestSequence.current) {
        requesting.current = false
        setWaiting(false)
        setBusy(false)
      }
    }
  }

  // Do not write an explicit vent or pause to disk, even while a cloud request is pending.
  const savePending = (base: AgentSession, userMessage: string) => {
    const intent = explicitIntent(userMessage)
    if (intent === 'listen' || intent === 'pause' || base.phase === 'listening') {
      saveAgentSession({...base,phase:'listening'})
      return base
    }
    return saveAgentSession(base)
  }

  const initialize = (memoryEnabled: boolean) => {
    if (initialized.current) return
    initialized.current = true

    if (initialRisk) {
      enterSafety(createAgentSession('', false), 'intake')
      return
    }

    if (!initialText) {
      const active = memoryEnabled ? getActiveAgentSession() : null
      if (active) {
        const { session: restored, pending } = restoreActiveSession(active)
        setSession(restored)
        if (pending) {
          failedTurn.current = { base: restored, ...pending }
          setCloudError('上次的回应中断了。已保留这次输入，你可以用本地规则继续。')
        } else if (restored.phase === 'running' && restored.timerEndsAt) {
          setRemainingSeconds(Math.max(0, Math.ceil((restored.timerEndsAt - Date.now()) / 1000)))
        }
        return
      }
    }

    const next = createAgentSession(initialText, memoryEnabled)
    savePending(next,initialText)
    setSession(next)
    trackAgentEvent('agent_session_start', { hasInitialState: Boolean(initialText), memoryEnabled })
    requestTurn(next, initialText, false, ['我没时间','我好焦虑','我又拖延了','我不想干活'].includes(initialText))
  }

  useEffect(() => {
    if (initialRisk || consent) initialize(consent?.granted === true)
  // initialize once for the route payload
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent, initialRisk])

  useEffect(() => {
    if (session?.phase !== 'running' || !session.timerEndsAt) return undefined
    const tick = () => {
      const left = Math.max(0, Math.ceil(((session.timerEndsAt || 0) - Date.now()) / 1000))
      setRemainingSeconds(left)
      if (left === 0) {
        const next = { ...session, phase: 'checkin' as const, timerEndsAt: undefined, updatedAt: Date.now() }
        persist(next)
      }
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  // timer is intentionally rebuilt only when its identity changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.phase, session?.timerEndsAt])

  useDidShow(() => {
    setSession((current) => {
      if (!current || current.phase !== 'running' || !current.timerEndsAt) return current
      const left = Math.max(0, Math.ceil((current.timerEndsAt - Date.now()) / 1000))
      setRemainingSeconds(left)
      if (left > 0) return current
      const next = { ...current, phase: 'checkin' as const, timerEndsAt: undefined, updatedAt: Date.now() }
      saveAgentSession(next)
      return next
    })
  })

  const decideConsent = (granted: boolean) => {
    const next = setAgentConsent(granted)
    trackAgentEvent('memory_consent', { granted })
    setConsentState(next)
  }

  const submit = (value: string, forcePlan = false, localOnly = false) => {
    if (!session || busy || cloudError || requesting.current) return
    if (isHighRiskInput(value)) {
      enterSafety(session)
      return
    }
    const clean = (forcePlan ? '直接给我方案' : value).trim().slice(0, 200)
    if (!clean) {
      Taro.showToast({ title: '再给收容员一点点线索吧', icon: 'none' })
      return
    }
    const next: AgentSession = {
      ...session,
      ...(editing ? {
        revision:true, previousStep:session.task?.firstStep.slice(0,100),
        phase:session.phase === 'care' ? 'care' as const : 'proposal' as const,
        monsterSlug:undefined, task:undefined, timerStartedAt:undefined, timerEndsAt:undefined,
        expectedSlot:undefined, blockReason:undefined,
      } : {}),
      action: undefined,
      turns: [...session.turns, createConversationTurn('user', clean)],
      updatedAt: Date.now(),
    }
    if (session.expectedSlot) trackAgentEvent('slot_answered', { slot: session.expectedSlot })
    setExpanded(false)
    const saved = savePending(next,clean)
    setSession(saved)
    setDraft('')
    if (editing) {
      if (saved.memoryEnabled) trackAgentEvent('understanding_feedback',{matched:false})
      setMatched(false)
      setEditing(false)
    }
    requestTurn(saved, clean, forcePlan, localOnly || forcePlan)
  }

  const startTask = () => {
    if (!session?.task || busy || editing) return
    const now = Date.now()
    const next: AgentSession = {
      ...session,
      phase: 'running',
      timerStartedAt: now,
      timerEndsAt: now + session.task.durationSeconds * 1000,
      updatedAt: now,
    }
    setRemainingSeconds(session.task.durationSeconds)
    trackAgentEvent('task_started', { kind: session.task.kind, seconds: session.task.durationSeconds })
    persist(next)
  }

  const finish = (outcome: SessionOutcome) => {
    if (!session) return
    const next = finishAgentSession(session, outcome, 0)
    if (outcome !== 'safety' && next.monsterSlug && shouldPersistCrossSessionArtifacts(next)) {
      const monster = findMonsterBySlug(next.monsterSlug)
      const result = {
        ...monster,
        inputText: next.slots.currentState || '',
        capturedAt: next.createdAt,
        collectionId: next.id,
      }
      saveLatestAnalysis(result)
      addToGallery(result, outcome === 'completed' || outcome === 'care_only')
    }
    if (outcome === 'completed' || outcome === 'care_only') createShareDraft(next)
    trackAgentEvent('session_completed', { outcome, rescopeCount: next.rescopeCount })
    setSession(next)
  }

  const rescope = (reason: BlockReason) => {
    if (!session) return
    trackAgentEvent('checkin_result', { result: 'blocked', reason })
    if (session.rescopeCount >= 2 || session.feedbackCount >= 2) {
      finish('abandoned')
      return
    }
    const next = rescopeAgentTask(session, reason)
    next.turns = [...next.turns, { ...createConversationTurn('assistant', '这一步再缩小一点，做到这里就可以停。'), source:'local' }]
    trackAgentEvent('task_rescoped', { reason, level: next.rescopeCount, seconds: next.task?.durationSeconds || 0 })
    persist(next)
  }

  const chooseAlternative = (fromFeedback = false, reason: TaskAdjustmentReason = 'requested_alternative') => {
    if (!session) return
    if (fromFeedback && session.feedbackCount >= 2) {
      finish('abandoned')
      return
    }
    const next = createAlternativeAgentTask(session, reason, fromFeedback)
    next.turns = [...next.turns, { ...createConversationTurn('assistant', '目标不变，这次换一个入口。'), source:'local' }]
    persist(next)
  }

  const continueAfterCare = () => {
    if (!session) return
    const next = switchTaskKind(session,'action')
    next.turns = [...next.turns, { ...createConversationTurn('assistant', '电量回来一点就够了。现在只推进一个能看见的小动作。'), source:'local' }]
    persist(next)
  }

  const action = session?.action
  const monster = session?.monsterSlug ? findMonsterBySlug(session.monsterSlug) : null

  const cloudNotice = <CloudTurnNotice error={cloudError} waiting={waiting} onRetry={() => {
    const failed = failedTurn.current
    if (failed) void requestTurn(failed.base, failed.message, failed.forcePlan)
  }} onLocal={() => {
    const failed = failedTurn.current
    if (failed) {
      // Invalidate any outstanding cloud reply before starting the local turn.
      requestSequence.current++
      requesting.current = false
      void requestTurn(failed.base, failed.message, failed.forcePlan, true)
    }
  }} />
  const editor = session && !busy && !cloudError && (editing || session.phase === 'listening' || session.phase === 'listened')
    ? <TurnEditor editing={editing} finished={session.phase === 'listened'} draft={draft} onDraft={setDraft} onSend={()=>submit(draft)}
      onCancel={()=>{
        setDraft('')
        if (editing) setEditing(false)
        else void Taro.reLaunch({url:'/pages/index/index'})
      }} /> : null
  const choices = session?.task && !editing && <TaskChoices session={session} matched={matched}
    onMatch={()=>{setMatched(true); if (session.memoryEnabled) trackAgentEvent('understanding_feedback',{matched:true})}}
    onEdit={()=>{setDraft(''); setEditing(true)}}
    onSwitch={()=>persist(switchTaskKind(session,session.task?.kind === 'care' ? 'action' : 'care'))}
    onSelect={n=>persist(selectTaskDuration(session,n))}
    onClose={()=>persist({...session,task:undefined,monsterSlug:undefined,phase:'listened',
      action:{type:'listen',finished:true,pause:true},
      turns:[...session.turns,createConversationTurn('assistant','先停在这里，等你有空我们再继续。')]})} />
  const feedback = session?.phase === 'completed' && <TaskRating value={rating} onRate={n=>{
    setRating(n)
    rateAgentSession(session,n)
    if (session.memoryEnabled) trackAgentEvent('task_helpfulness',{score:n})
  }} />
  if (initialRisk && !session) return null
  if (desktop && DesktopAgent) return <DesktopAgent editor={editor} choices={choices} feedback={feedback} cloudNotice={cloudNotice} consent={consent} session={session} busy={busy} draft={draft} remainingSeconds={remainingSeconds} onDraft={setDraft} onConsent={decideConsent} onSubmit={submit} onStart={startTask} onCheckin={() => session && persist({ ...session, phase: 'checkin', timerEndsAt: undefined, updatedAt: Date.now() })} onRescope={rescope} onAlternative={chooseAlternative} onFinish={(outcome) => { if (outcome === 'completed') trackAgentEvent('checkin_result', { result: 'completed' }); finish(outcome) }} onContinueCare={continueAfterCare} />

  if (session?.phase === 'safety_handoff' && session.safety) return (
    <View className='page agent-page'>
      <PageHeader title='安全回应' showShare={false} systemSafe />
      <View className='agent-safety glass-card' role='alert'>
        <Text className='agent-safety__title'>{session.safety.title}</Text>
        <Text>{session.safety.body}</Text>
        <View className='agent-safety__action'>{session.safety.action}</View>
        <Button className='secondary-button' onClick={() => Taro.reLaunch({ url: '/pages/index/index' })}>回到首页</Button>
      </View>
    </View>
  )

  return (
    <View className={session?.task ? 'page agent-page agent-page--task' : 'page agent-page'}>
      <Decorations />
      <PageHeader title='行动收容室' showShare={false} systemSafe />
      {cloudNotice}

      {!consent ? (
        <View className='agent-consent glass-card'>
          <Image src={shelterGuide} mode='aspectFit' />
          <Text className='agent-consent__eyebrow'>第一次见面，先约定记忆方式</Text>
          <Text className='agent-consent__title'>要让收容员记住哪些小线索？</Text>
          <Text className='agent-consent__body'>完整对话只保存在这台设备 14 天；之后仅保留不含原话的怪兽、行动和完成情况摘要。你随时可以在“我的”里清除。</Text>
          <Button className='primary-button' onClick={() => decideConsent(true)}>允许本地记忆</Button>
          <Button className='secondary-button' onClick={() => decideConsent(false)}>仅完成这一次</Button>
        </View>
      ) : (
        <>
          <View className='agent-guide glass-card'>
            <View className='agent-guide__glow' />
            <Image src={shelterGuide} mode='aspectFit' />
            <View className='agent-guide__copy'>
              <Text className='agent-guide__role'>紫色收容员 · 在岗</Text>
              <Text className='agent-guide__title'>{session ? editing ? '重新听你说' : phaseLabels[session.phase] || '正在陪你行动' : '正在打开行动档案'}</Text>
              <Text className='agent-guide__meta'>{session?.action?.type === 'listen' ? '这段话不加入行动记录。' : '一次只处理一只怪兽，一次只往前一点点。'}</Text>
            </View>
            {session && session.turns.length > (session.task ? 1 : 2) && <Button className='agent-history-link' onClick={()=>setExpanded(v=>!v)}>{expanded ? '收起对话' : '查看对话'}</Button>}
          </View>

          <View className='agent-workspace'>
          <View className='agent-thread' aria-live='polite'>
            {session?.turns.slice(expanded ? 0 : session.task ? -1 : -2).map((turn) => (
              <View key={turn.id} className={`agent-bubble agent-bubble--${turn.role}`}>
                {turn.role === 'assistant' && <Text className='agent-bubble__name'>收容员</Text>}
                <Text>{turn.content}</Text>{turn.source && <Text className='cloud-response-source'>{sourceLabels[turn.source]}</Text>}
              </View>
            ))}
            {busy && <View className='agent-bubble agent-bubble--assistant agent-bubble--typing'><Text>正在翻找行动钥匙</Text><Text>•••</Text></View>}
          </View>

          <View className='agent-workspace__action'>
          {session?.phase === 'clarifying' && action?.type === 'ask_slot' && !busy && (
            <View className='agent-input-card glass-card'>
              <View className='agent-options'>
                {action.options.map((option) => <Button key={option} onClick={() => submit(option, false, true)}>{option}</Button>)}
              </View>
              <Textarea
                ariaLabel='回复收容员'
                maxlength={200}
                value={draft}
                placeholder='也可以用自己的话告诉收容员…'
                onInput={(event) => setDraft(event.detail.value)}
              />
              <View className='agent-input-card__actions'>
                <Button className='secondary-button' onClick={() => submit('', true)}>直接给我方案</Button>
                <Button className='primary-button' disabled={!draft.trim()} onClick={() => submit(draft)}>继续</Button>
              </View>
            </View>
          )}

          {editor}
          {!editor && session?.task && ['care', 'proposal', 'ready'].includes(session.phase) && (
            <>
              {monster && <View className='agent-monster-card glass-card'>
                <View className='agent-monster-card__photo'><Image src={monster.image} mode='aspectFit' /></View>
                <View className='agent-monster-card__copy'>
                  <Text className='agent-monster-card__eyebrow'>CAPTURED · {monster.monsterType}</Text>
                  <Text className='agent-monster-card__name'>{monster.monsterName}</Text>
                  <Text>“{monster.catchphrase}”</Text>
                </View>
              </View>}
              <View className={`agent-task-card glass-card agent-task-card--${session.task.kind}`}>
                <View className='agent-task-card__top'>
                  <Text>{session.task.kind === 'care' ? '照顾动作' : '微行动任务'}</Text>
                  <Text>{formatDurationLabel(session.task.durationSeconds)}</Text>
                </View>
                <Text className='agent-task-card__title'>{session.task.title}</Text>
                <Text className='agent-task-card__reason'>{session.task.rationale}</Text>
                <View className='agent-task-card__step'><Text>第一步</Text><Text>{session.task.firstStep}</Text></View>
                <View className='agent-task-card__done'><Text>完成标准</Text><Text>{session.task.completionCriterion}</Text></View>
                {choices}
                <Button className='primary-button' onClick={startTask}>{session.task.kind === 'care' ? '开始照顾计时' : '开始计时'}</Button>
                <View className='agent-task-card__links'>
                  {session.task.kind === 'care' ? (
                    <Text>随时可以暂停，不必勉强自己。</Text>
                  ) : (
                    <><Button onClick={() => rescope('too_hard')}>太难了</Button><Button onClick={() => chooseAlternative()}>换一步</Button></>
                  )}
                </View>
              </View>
            </>
          )}

          {session?.phase === 'running' && session.task && (
            <View className='agent-timer glass-card'>
              <Text className='agent-timer__eyebrow'>{session.task.kind === 'care' ? '正在照顾小怪兽' : '只做这一小步'}</Text>
              <Text className='agent-timer__clock'>{formatTime(remainingSeconds)}</Text>
              <Text className='agent-timer__task'>{session.task.firstStep}</Text>
              <View className='agent-timer__pulse'><View /></View>
              <View className='agent-timer__actions'>
                <Button className='primary-button' onClick={() => persist({ ...session, phase: 'checkin', timerEndsAt: undefined, updatedAt: Date.now() })}>我做完了</Button>
                {session.task.kind === 'action' && <Button className='secondary-button' onClick={() => rescope('distracted')}>我卡住了</Button>}
              </View>
            </View>
          )}

          {session?.phase === 'checkin' && session.task?.kind === 'care' && (
            <View className='agent-checkin glass-card'>
              <Text className='agent-checkin__title'>现在比刚才多一点选择了吗？</Text>
              <Text className='agent-checkin__body'>不需要突然充满电，一点点就够。</Text>
              <Button className='primary-button' onClick={continueAfterCare}>舒服一点，继续一小步</Button>
              <Button className='secondary-button' onClick={() => finish('care_only')}>今天照顾到这里</Button>
            </View>
          )}

          {session?.phase === 'checkin' && session.task?.kind === 'action' && (
            <View className='agent-checkin glass-card'>
              <Text className='agent-checkin__title'>收容员回来啦，刚才发生了什么？</Text>
              <Text className='agent-checkin__body'>完成不是满分，是你留下了一个能看见的小痕迹。</Text>
              <Button className='primary-button' onClick={() => { trackAgentEvent('checkin_result', { result: 'completed' }); finish('completed') }}>达到完成标准了</Button>
              <View className='agent-options agent-options--checkin'>
                <Button onClick={() => rescope('too_hard')}>太难了</Button>
                <Button onClick={() => rescope('distracted')}>被打断了</Button>
                <Button onClick={() => rescope('low_energy')}>没电了</Button>
                <Button onClick={() => rescope('unclear')}>还是不清楚</Button>
              </View>
              <Button className='agent-checkin__mismatch' onClick={() => chooseAlternative(true, 'mismatch')}>这个任务不适合我</Button>
            </View>
          )}

          {session && ['completed', 'abandoned'].includes(session.phase) && (
            <View className='agent-complete glass-card'>
              <Text className='agent-complete__stamp'>{session.phase === 'completed' ? 'ACTION CAPTURED' : 'GENTLE PAUSE'}</Text>
              <Image src={monster?.image || shelterGuide} mode='aspectFit' />
              <Text className='agent-complete__title'>{session.phase === 'completed' ? '你真的往前走了一小步' : '今天停下来，也不算失败'}</Text>
              <Text className='agent-complete__body'>{session.phase === 'completed' ? session.task?.completionCriterion : session.memoryEnabled && !storageIssue ? '收容员已经记下卡住的位置，下次不用再从零解释。' : '这次先停在这里，下次可以从更小的一步开始。'}</Text>
              {feedback}
              {session.phase === 'completed' && monster && <Button className='primary-button' onClick={() => Taro.navigateTo({ url: `/pages/share/index?template=discharge&sessionId=${encodeURIComponent(session.id)}` })}>生成出院证明</Button>}
              <Button className='secondary-button' onClick={() => Taro.reLaunch({ url: '/pages/agent/index' })}>再收容一只</Button>
              <Button className='agent-complete__home' onClick={() => Taro.reLaunch({ url: '/pages/index/index' })}>回到首页</Button>
            </View>
          )}
          </View>
          </View>
        </>
      )}
    </View>
  )
}
