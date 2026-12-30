import { Text, Textarea, View } from '@tarojs/components'
import { CloudButton as Choice } from './CloudButton'
import type { AgentSession, MicroTask } from '../types/agent'
import './agent-choices.less'

export function TurnEditor({ draft, editing, finished, onDraft, onSend, onCancel }: {
  draft:string; editing:boolean; finished:boolean; onDraft:(s:string)=>void; onSend:()=>void; onCancel:()=>void
}) {
  const placeholder = editing ? '比如，其实周报写完了，我只想检查数字…' : '想说什么都可以…'
  return <View className='agent-editor'>
    {!finished && <>
      <Text>{editing ? '哪里理解偏了？说说现在的情况。' : '再说一句就好，今天不用做任务。'}</Text>
      {process.env.TARO_ENV === 'h5'
        ? <textarea id='agent-correction' data-d-textarea aria-label={editing ? '纠正理解' : '说一句'} maxLength={200} value={draft} placeholder={placeholder} onChange={e=>onDraft(e.target.value)} />
        : <Textarea ariaLabel={editing ? '纠正理解' : '说一句'} maxlength={200} value={draft} placeholder={placeholder} onInput={e=>onDraft(e.detail.value)} />}
      <Choice className='primary-button' disabled={!draft.trim()} onClick={onSend}>{editing ? '重新理解' : '说一句'}</Choice>
    </>}
    <Choice className='secondary-button' onClick={onCancel}>{editing ? '取消修改' : finished ? '回到首页' : '今天先到这里'}</Choice>
  </View>
}

export function TaskChoices({ session, onEdit, onSwitch, onSelect, onClose, onMatch, matched }: {
  session:AgentSession; onEdit:()=>void; onSwitch:()=>void; onSelect:(n:MicroTask['durationSeconds'])=>void
  onClose:()=>void; onMatch:()=>void; matched:boolean
}) {
  const task = session.task!
  const cap = Math.min(session.slots.timeLimitSeconds ?? 600, task.kind === 'care' ? 120 : 600,
    session.rescopeCount === 2 ? 30 : session.rescopeCount ? 120 : 600)
  const times = ([30,120,300,600] as const).filter(n=>n<=cap)
  return <View className='agent-choices'>
    {times.length > 1 && <View className='agent-choice-row agent-choice-time'>
      <Text>用时</Text>
      {times.map(n=><Choice key={n} className={task.durationSeconds === n ? 'choice-active' : 'choice-other'} checked={task.durationSeconds === n} onClick={()=>onSelect(n)}>{n === 30 ? '30 秒' : (n/60)+' 分钟'}</Choice>)}
    </View>}
    <View className='agent-choice-row'>
      <Choice disabled={matched} onClick={onMatch}>{matched ? '已确认' : '抓对了'}</Choice>
      <Choice onClick={onEdit}>理解偏了</Choice>
      <Choice onClick={onSwitch}>{task.kind === 'care' ? '直接行动' : '先照顾一下'}</Choice>
      <Choice onClick={onClose}>先到这里</Choice>
    </View>
  </View>
}

export function TaskRating({value, onRate}: {value:number; onRate:(n:1|2|3)=>void}) {
  return <View className='agent-choices'>
    <Text>{value ? '谢谢你告诉我。' : '这一步有帮助吗？（可选）'}</Text>
    <View className='agent-choice-row'>
      {(['不太合拍','有一点帮助','很有帮助'] as const).map((t,i) =>
        <Choice key={t} className={value === i+1 ? 'choice-active' : 'choice-other'} onClick={()=>onRate((i+1) as 1|2|3)}>{t}</Choice>)}
    </View>
  </View>
}
