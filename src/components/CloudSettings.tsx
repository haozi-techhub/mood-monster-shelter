import { CloudButton } from './CloudButton'
import { Input, Text, View } from '@tarojs/components'
import { useState, useSyncExternalStore } from 'react'
import { activateCloud, cloudAccess, deactivateCloud, getCloudStatus } from '../services/cloudAccess'
import { cloudApiBaseUrl } from '../utils/runtime'
import './cloud.less'

export function CloudSettings({ showTitle = true }: { showTitle?: boolean }) {
  const access = useSyncExternalStore(cloudAccess.subscribe, cloudAccess.getSnapshot, cloudAccess.getSnapshot)
  const [status, setStatus] = useState<Awaited<ReturnType<typeof getCloudStatus>> | null>(null)
  const [code, setCode] = useState(''), [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const run = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setMessage('')
    try { await work() } catch (error) { setMessage(error instanceof Error ? error.message : '暂时未能连接，请稍后重试。') }
    finally { setBusy(false) }
  }
  return <View className='cloud-settings'>{showTitle && <Text className='cloud-settings__title'>云端回应</Text>}
    <Text>云端模型会理解你的表达，建议追问和行动。怪兽、时长和计时由程序控制。</Text>
    {!cloudApiBaseUrl ? <Text className='cloud-settings__message'>当前使用本地版本。云端服务尚未配置，所有核心行动仍可使用。</Text> : access.mode === 'cloud' ? <>
      <Text>{access.simulated ? '本地接口联调已激活 · 模拟回应，非真实 AI' : '内测访问已激活 · 凭据仅本次打开有效'}</Text>
      <CloudButton className='secondary-button' disabled={busy} onClick={() => run(async () => { await deactivateCloud(); setCode(''); setAccepted(false); setMessage('已退出云端，后续使用本地规则。') })}>退出云端模式</CloudButton>
    </> : <>
      <CloudButton className='secondary-button' disabled={busy} onClick={() => run(async () => { setStatus(await getCloudStatus()); setAccepted(false) })}>查看云端使用说明</CloudButton>
      {status && <>
        <Text>{status.simulated ? '当前是本地模拟联调，不会调用真实模型。' : '开启后，本轮输入、上一个问题、必要线索和纠正时的上一步动作会发送到配置的模型服务。应用云数据库不保存聊天原文；供应商处理说明如下。'}</Text>
        <Text>{status.providerNotice || '模型尚未开放。'}</Text>
        <Text>本地记忆单独决定。首版不上传跨会话摘要，访问凭据只在页面内存中保存，刷新后需重新激活。</Text>
        {status.cloudAvailable ? <>
          {process.env.TARO_ENV === 'h5' ? <input type='password' value={code} maxLength={128} autoComplete='off' placeholder='输入内测邀请码' aria-label='内测邀请码' onChange={e => setCode(e.target.value)} /> : <Input password value={code} maxlength={128} placeholder='输入内测邀请码' aria-label='内测邀请码' onInput={e => setCode(e.detail.value)} />}
          <CloudButton className='cloud-consent' checked={accepted} aria-label={accepted ? '已同意本次云端处理，点击取消' : '同意本次云端处理'} disabled={busy} onClick={() => setAccepted(v => !v)}>{accepted ? '☑' : '□'} 我已阅读并同意本次云端处理</CloudButton>
          <CloudButton className='primary-button' disabled={busy || !accepted || code.trim().length < 24} onClick={() => run(async () => { await activateCloud(code, status.consentVersion, status.simulated); setCode(''); setMessage('已激活，可回到收容室继续。') })}>{busy ? '正在连接…' : '激活内测访问'}</CloudButton>
        </> : <Text>云端尚未开放，请继续使用本地版本。</Text>}
      </>}
    </>}
    {message && <View className='cloud-settings__message' role='status' aria-live='polite'>{message}</View>}
  </View>
}
