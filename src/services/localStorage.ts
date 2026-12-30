import Taro from '@tarojs/taro'
import { createLocalStore } from './localStore'

export const localStore = createLocalStore({
  get: (key) => Taro.getStorageSync(key),
  set: (key, value) => Taro.setStorageSync(key, value),
  remove: (key) => Taro.removeStorageSync(key),
})

export const storageIssueMessage = {
  temporary: '当前设备无法可靠保存记录。你仍可完成本次行动，但离开或刷新后可能丢失；请检查浏览器权限或存储空间。',
  clear_failed: '部分本地数据未能删除，本次打开期间已停止读取这些旧数据。请重试清空；如仍失败，请在浏览器或系统设置中清除本站数据。刷新后旧数据或设置可能重新出现。',
}
