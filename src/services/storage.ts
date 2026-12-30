import { defaultMonster, type MonsterProfile } from '../data/monsters'
import { getAgentConsent } from './agentStorage'
import { localStore } from './localStorage'

export interface AnalysisResult extends MonsterProfile {
  inputText: string
  capturedAt: number
  collectionId: string
  safety?: {
    title: string
    body: string
    action: string
  }
}

export interface GalleryRecord {
  collectionId: string
  monsterSlug: string
  capturedAt: number
  count: number
  completed: boolean
}

const LATEST_KEY = 'mms:latest-analysis'
const GALLERY_KEY = 'mms:gallery'
// Legacy loading → archive → poster still needs a handoff when memory is off.
let temporaryAnalysis: AnalysisResult | null = null

export const createDefaultAnalysis = (): AnalysisResult => ({
  ...defaultMonster,
  inputText: '我还没准备好，等我再学一阵子。',
  capturedAt: Date.now(),
  collectionId: `MM-${Date.now()}`,
})

const withoutRawInput = (result: AnalysisResult): AnalysisResult => result.safety
  ? { ...createDefaultAnalysis(), inputText: '', capturedAt: result.capturedAt, collectionId: result.collectionId, safety: result.safety }
  : { ...result, inputText: '' }

export const saveLatestAnalysis = (result: AnalysisResult) => {
  const sanitized = withoutRawInput(result)
  if (!getAgentConsent()?.granted) {
    temporaryAnalysis = sanitized
    return false
  }
  temporaryAnalysis = null
  return localStore.write(LATEST_KEY, sanitized)
}

export const sanitizeLatestAnalysisStorage = (): AnalysisResult | null => {
  try {
    const stored = localStore.read<AnalysisResult | null>(LATEST_KEY, null)
    if (!stored) return null
    const sanitized = withoutRawInput(stored)
    if (stored.inputText || stored.safety) localStore.write(LATEST_KEY, sanitized)
    return sanitized
  } catch {
    return null
  }
}

export const getLatestAnalysis = (): AnalysisResult => {
  const result = getAgentConsent()?.granted ? sanitizeLatestAnalysisStorage() : temporaryAnalysis
  return result || createDefaultAnalysis()
}

export const consumeLatestAnalysis = (): AnalysisResult => {
  const result = getLatestAnalysis()
  if (result.safety) {
    if (result === temporaryAnalysis) temporaryAnalysis = null
    else localStore.remove(LATEST_KEY)
  }
  return result
}

export const getGalleryRecords = (): GalleryRecord[] => {
  if (!getAgentConsent()?.granted) return []
  try {
    const records = localStore.read<GalleryRecord[]>(GALLERY_KEY, [])
    if (!Array.isArray(records)) return []
    const realRecords = records.filter((record) => record && typeof record.collectionId === 'string' && typeof record.monsterSlug === 'string' && !record.collectionId.startsWith('DEMO-'))
    if (realRecords.length !== records.length) localStore.write(GALLERY_KEY, realRecords)
    return realRecords
  } catch {
    return []
  }
}

export const addToGallery = (result: AnalysisResult, completed = false): boolean => {
  if (result.safety || !getAgentConsent()?.granted) return false
  const records = getGalleryRecords()
  const existing = records.find((record) => record.monsterSlug === result.slug)
  const next = existing
    ? records.map((record) => record.monsterSlug === result.slug
      ? { ...record, capturedAt: Date.now(), count: record.count + 1, completed: completed || record.completed }
      : record)
    : [{ collectionId: result.collectionId, monsterSlug: result.slug, capturedAt: Date.now(), count: 1, completed }, ...records]
  return localStore.write(GALLERY_KEY, next)
}

export const clearMonsterData = (): boolean => {
  temporaryAnalysis = null
  return localStore.removeMany([LATEST_KEY, GALLERY_KEY])
}
