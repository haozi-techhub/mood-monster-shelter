import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useSyncExternalStore } from 'react'
import { cloudAccess } from '../services/cloudAccess'
import { localStore, storageIssueMessage } from '../services/localStorage'

export function PreviewNotice() {
  const access = useSyncExternalStore(cloudAccess.subscribe, cloudAccess.getSnapshot, cloudAccess.getSnapshot)
  const mode = access.mode === 'cloud' ? access.simulated ? '接口模拟 · 非真实 AI' : '云端已启用' : '本地规则 · 未调用 AI'
  const issue = useSyncExternalStore(localStore.subscribe, localStore.getIssue, localStore.getIssue)
  return (
    <View className='preview-notice' role='note' aria-label={mode}>
      <View className='preview-notice__identity'><View className='preview-notice__dot' /><Text>心情怪兽收容所 · 体验预览</Text></View>
      <Text className='preview-notice__mode'>{mode}</Text>
      {issue && <Button className='preview-notice__storage' aria-label='查看存储异常详情' onClick={() => Taro.showModal({ title: issue === 'clear_failed' ? '清理尚未完成' : '记录暂未可靠保存', content: storageIssueMessage[issue], showCancel: false, confirmText: '我知道了' })}>{issue === 'clear_failed' ? '清理未完成 · 详情' : '存储异常 · 详情'}</Button>}
    </View>
  )
}
