import Taro from '@tarojs/taro'
import { cloudApiBaseUrl } from '../utils/runtime'

type Access = { mode: 'local' | 'cloud'; token: string; expiresAt: number; simulated: boolean }
let state: Access = { mode: 'local', token: '', expiresAt: 0, simulated: false }
let generation = 0
let expiryTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const update = (next: Access) => { state = next; generation += 1; listeners.forEach(fn => fn()) }
export const cloudAccess = { subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }, getSnapshot: () => state }
export const cloudErrors: Record<string, string> = {
  ACCESS_DENIED: '内测资格无效或已撤销，请在“我的”重新激活。', ACCESS_EXPIRED: '内测访问已到期，请重新输入邀请码。',
  RATE_LIMITED: '当前调用额度已用完，请稍后重试，或使用基础模式继续。',
  REQUEST_IN_PROGRESS: '这次请求仍在处理中，请使用基础模式继续，避免重复提交。',
  REQUEST_ALREADY_FINISHED: '这次请求已经处理，但结果未能送达。可以使用基础模式，或主动再试一次。',
  NETWORK_ERROR: '网络未能连接，输入还在，可以使用基础模式继续。',
  UNAVAILABLE: '云端暂时不可用，可以使用基础模式继续。', INVALID_REQUEST: '本轮信息暂时无法发送，可以使用基础模式继续。',
  INVALID_RESPONSE: '云端回复格式有误，可以使用基础模式继续。', TIMEOUT: '等待云端超时，输入还在，可以使用基础模式继续。',
  SESSION_CHANGED: '云端访问已切换，本次回复未采用。', not_configured: '云端模型尚未开放，可以使用基础模式继续。',
  timeout: '模型回应超时，可以使用基础模式继续。', provider_error: '模型暂时无法回应，可以使用基础模式继续。',
  invalid_output: '模型回应格式有误，可以使用基础模式继续。', unsafe_output: '这次模型回应未通过检查，可以使用基础模式继续。',
}
export class CloudError extends Error {
  code: string
  constructor(code: string, retryAfterSeconds?: number) {
    super((cloudErrors[code] || cloudErrors.UNAVAILABLE) + (retryAfterSeconds ? ` 约 ${Math.ceil(retryAfterSeconds / 60)} 分钟后可再试。` : ''))
    this.code = code
  }
}
export async function apiRequest(path: string, method: 'GET' | 'POST' | 'DELETE', data?: unknown, token?: string): Promise<any> {
  if (!cloudApiBaseUrl) throw new CloudError('UNAVAILABLE')
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const task = Taro.request({url: `${cloudApiBaseUrl}${path}`, method, data,
      header: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, timeout: 25000 })
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => { task.abort?.(); reject(new CloudError('TIMEOUT')) }, 25000) })
    const response = await Promise.race([task, deadline])
    const body = response.data as any
    if (!body || typeof body !== 'object') throw new CloudError('INVALID_RESPONSE')
    if (response.statusCode < 200 || response.statusCode >= 300 || body.ok !== true) throw new CloudError(body.error?.code || 'UNAVAILABLE', body.error?.retryAfterSeconds)
    return body
  } catch (error) {
    if (error instanceof CloudError) throw error
    throw new CloudError('NETWORK_ERROR')
  } finally { clearTimeout(timer) }
}
export const getCloudStatus = async () => {
  const {data} = await apiRequest('/api/v1/status','GET')
  if (data?.protocolVersion !== 1 || typeof data.cloudAvailable !== 'boolean' || typeof data.providerNotice !== 'string' || data.consentVersion !== 'cloud-v2') throw new CloudError('INVALID_RESPONSE')
  return data as { protocolVersion: number; cloudAvailable: boolean; providerNotice: string; consentVersion: string; simulated?: boolean }
}
export async function activateCloud(inviteCode: string, consentVersion: string, simulated = false) {
  if (consentVersion !== 'cloud-v2') throw new CloudError('INVALID_RESPONSE')
  const before = generation
  const {data} = await apiRequest('/api/v1/access/exchange','POST',{inviteCode: inviteCode.trim(), cloudConsentVersion: consentVersion, cloudConsentAccepted: true})
  if (before !== generation) throw new CloudError('SESSION_CHANGED')
  if (!/^[a-f0-9]{64}$/.test(data?.token || '') || !Number.isFinite(data.expiresAt) || data.expiresAt <= Date.now()) throw new CloudError('INVALID_RESPONSE')
  clearTimeout(expiryTimer)
  update({mode:'cloud',token:data.token,expiresAt:data.expiresAt,simulated})
  expiryTimer = setTimeout(() => useLocalMode(), Math.min(2147483647, data.expiresAt - Date.now()))
}
export function useLocalMode() {
  clearTimeout(expiryTimer)
  update({mode:'local',token:'',expiresAt:0,simulated:false})
}
export async function deactivateCloud() {
  const token=state.token
  useLocalMode() // Stop all future sends even if server revocation fails.
  if(token) await apiRequest('/api/v1/access/session','DELETE',undefined,token)
}
export async function sendCloudTurn(turn: unknown) {
  if(state.mode !== 'cloud' || state.expiresAt <= Date.now()) {useLocalMode();throw new CloudError('ACCESS_EXPIRED')}
  const before=generation, access=state
  const requestId = `turn-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
  let result
  try { result=await apiRequest('/api/v1/agent/turn','POST',{requestId,turn},access.token) }
  catch(error) { if(error instanceof CloudError && ['ACCESS_EXPIRED','ACCESS_DENIED'].includes(error.code) && before===generation) useLocalMode(); throw error }
  if(before !== generation) throw new CloudError('SESSION_CHANGED')
  if(result.meta?.requestId !== requestId || !['model','fallback','safety'].includes(result.meta?.source)) throw new CloudError('INVALID_RESPONSE')
  return {...result, simulated: access.simulated}
}
