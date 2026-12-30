import { useSyncExternalStore } from 'react'
import { cloudAccess } from '../services/cloudAccess'
import { CloudButton } from './CloudButton'
import { Text, View } from '@tarojs/components'
import './cloud.less'
export const sourceLabels = { local: '本地规则回应', model: '云端 AI 理解 · 规则校验', safety: '安全回应', simulated: '接口联调模拟回应 · 非真实 AI' }
export function CloudTurnNotice({error, waiting, onRetry, onLocal}: {error: string; waiting?: boolean; onRetry: () => void; onLocal: () => void}) {
  const access = useSyncExternalStore(cloudAccess.subscribe, cloudAccess.getSnapshot, cloudAccess.getSnapshot)
  if (!error && !waiting) return null
  return <View className='cloud-turn-notice' role='alert'><Text>{error || '还在等云端回应，可以直接用本地规则继续。'}</Text><View>{!waiting && access.mode === 'cloud' && <CloudButton className='secondary-button' onClick={onRetry}>重新尝试云端</CloudButton>}<CloudButton className='primary-button' onClick={onLocal}>基础模式继续</CloudButton></View></View>
}
