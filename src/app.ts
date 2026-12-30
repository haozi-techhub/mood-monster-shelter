import Taro from '@tarojs/taro'
import { View } from '@tarojs/components'
import { createElement, useEffect, useSyncExternalStore, type ReactNode } from 'react'

import { localStore } from './services/localStorage'
import { PreviewNotice } from './components/PreviewNotice'
import { purgeExpiredAgentData } from './services/agentStorage'
import { sanitizeLatestAnalysisStorage } from './services/storage'
import { isWebPreview } from './utils/runtime'
import './app.less'

if (process.env.TARO_ENV === 'h5') require('./web-preview.less')

purgeExpiredAgentData()
sanitizeLatestAnalysisStorage()

export default function App({ children }: { children: ReactNode }) {
  const issue = useSyncExternalStore(localStore.subscribe, localStore.getIssue, localStore.getIssue)
  useEffect(() => {
    if (issue) void Taro.showToast({ title: issue === 'clear_failed' ? '部分数据未删除，请在我的页面重试' : '存储不可用，记录仅本次打开有效', icon: 'none', duration: 4000 })
  }, [issue])
  if (isWebPreview) {
    return createElement(View, { className: 'web-preview-frame' }, createElement(PreviewNotice), children)
  }
  return children
}
