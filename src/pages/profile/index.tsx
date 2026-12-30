import { Button, Image, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useMemo, useState } from 'react'

import shelterGuide from '../../assets/monsters/shelter-guide.png'
import { CloudSettings } from '../../components/CloudSettings'
import { Decorations } from '../../components/Decorations'
import { PageHeader } from '../../components/PageHeader'
import { TabPageLayout } from '../../components/TabPageLayout'
import {
  clearAgentData,
  getAgentConsent,
  getAgentStats,
  getMemorySummaries,
  setAgentConsent,
} from '../../services/agentStorage'
import { clearAgentEvents, trackAgentEvent } from '../../services/analytics'
import { clearMonsterData } from '../../services/storage'
import { localStore, storageIssueMessage } from '../../services/localStorage'
import './index.less'
import { useDesktop } from '../../utils/useDesktop'

const DesktopProfile: typeof import('../../desktop/Profile').DesktopProfile | null = process.env.TARO_ENV === 'h5' ? require('../../desktop/Profile').DesktopProfile : null

export default function ProfilePage() {
  const desktop = useDesktop()
  const [refreshKey, setRefreshKey] = useState(0)
  const [feedback, setFeedback] = useState('')
  const consent = useMemo(() => getAgentConsent(), [refreshKey])
  const stats = useMemo(() => getAgentStats(), [refreshKey])
  const summaries = useMemo(() => getMemorySummaries(), [refreshKey])
  useDidShow(() => setRefreshKey((key) => key + 1))

  const enableMemory = () => {
    setAgentConsent(true)
    trackAgentEvent('memory_consent', { granted: true, source: 'profile' })
    setRefreshKey((key) => key + 1)
    const message = localStore.getIssue() ? storageIssueMessage.temporary : '本地记忆已开启。'
    setFeedback(message)
    void Taro.showToast({ title: localStore.getIssue() ? '记忆设置暂未可靠保存' : '本地记忆已开启', icon: 'none' })
  }

  const clearRecords = (disable = false) => {
    if (disable) setAgentConsent(false)
    // Run every removal even when an earlier one failed.
    const results = [clearAgentData(true), clearMonsterData(), clearAgentEvents()]
    const cleared = results.every(Boolean)
    const settingsSaved = !localStore.getIssue()
    const message = !cleared
      ? storageIssueMessage.clear_failed
      : disable && !settingsSaved
        ? '记录已清空，但关闭记忆的设置暂未可靠保存。请重试；刷新后请检查记忆开关。'
        : disable ? '本地记忆已关闭，记录已清空。' : '本地收容记录已清空。'
    setFeedback(message)
    setRefreshKey((key) => key + 1)
    void Taro.showToast({ title: !cleared ? '部分数据未删除，请重试' : disable && !settingsSaved ? '关闭设置暂未保存' : disable ? '记忆已关闭，记录已清空' : '本地收容记录已清空', icon: 'none' })
  }
  const applyDisable = () => clearRecords(true)
  const applyClear = () => clearRecords()

  const disableMemory = async () => {
    const result = await Taro.showModal({ title: '关闭本地记忆？', content: '完整对话、行动记录、怪兽图鉴、长期摘要和本地指标会一起清除。' })
    if (result.confirm) applyDisable()
  }
  const clearAll = async () => {
    const result = await Taro.showModal({ title: '清空收容记录？', content: '这会删除本机上的完整对话、结构化摘要、怪兽图鉴和本地指标，无法撤销。' })
    if (result.confirm) applyClear()
  }
  if (desktop && DesktopProfile) return <DesktopProfile consent={consent} stats={stats} feedback={feedback} onEnable={enableMemory} onDisable={applyDisable} onClear={applyClear} />

  return (
    <TabPageLayout active='profile' className='profile-page'>
      <Decorations />
      <PageHeader title='我的收容所' showShare={false} />

      <View className='profile-hero glass-card'>
        <Image src={shelterGuide} mode='aspectFit' />
        <View><Text className='profile-hero__tag'>LOCAL SHELTER</Text><Text className='profile-hero__title'>只属于这台设备的小收容所</Text><Text>没有登录，也不会把完整对话存进云端用户画像。</Text></View>
      </View>

      <View className='profile-stats'>
        <View className='glass-card'><Text>{stats.sessions}</Text><Text>记忆摘要</Text></View>
        <View className='glass-card'><Text>{stats.completed}</Text><Text>已完成</Text></View>
        <View className='glass-card'><Text>{stats.completionRate}%</Text><Text>完成率</Text></View>
      </View>

      <View className='profile-section glass-card'>
        <View className='profile-section__title'><View><Text>本地记忆</Text><Text>{consent?.granted ? '已开启' : '未开启'}</Text></View><View className={`profile-memory-dot ${consent?.granted ? 'is-on' : ''}`} /></View>
        <Text className='profile-section__body'>开启后，完整对话在本机保留 14 天；到期后只留下怪兽、行动类型和完成情况等结构化摘要，不保留你的原话。</Text>
        {consent?.granted
          ? <Button className='secondary-button' onClick={disableMemory}>关闭并清除记忆</Button>
          : <Button className='primary-button' onClick={enableMemory}>开启本地记忆</Button>}
      </View>

      <View className='profile-section glass-card'>
        <View className='profile-section__title'><View><Text>数据保留说明</Text><Text>14 DAYS</Text></View></View>
        <View className='profile-retention'>
          <View><Text>0–14天</Text><Text>完整对话仅保存在本机，用于继续未完成的行动。</Text></View>
          <View><Text>14天后</Text><Text>仅保留不含原话的结构化摘要，用于发现行动规律。</Text></View>
          <View><Text>随时可删</Text><Text>关闭记忆或清空记录后立即从本机删除。</Text></View>
        </View>
      </View>

      <View className='profile-section glass-card'><CloudSettings /></View>

      <View className='profile-section profile-section--danger glass-card'>
        <View className='profile-section__title'><View><Text>清理收容所</Text><Text>{summaries.length} 条长期摘要</Text></View></View>
        <Text className='profile-section__body'>清除后，发现页会重新从三次有效收容开始学习。</Text>
        <Button className='secondary-button' onClick={clearAll}>清空本地数据</Button>
        {feedback && <View className='profile-section__body' role='status' aria-live='polite'>{feedback}</View>}
      </View>

      <View className='profile-boundary'><Text>心情怪兽收容所是轻量自我观察和行动工具，不提供医疗或心理诊断。</Text></View>
    </TabPageLayout>
  )
}
