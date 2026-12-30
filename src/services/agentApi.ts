import { buildFallbackAgentResponse, isValidAgentResponse, safetyResponse } from './agentEngine'
import { isHighRiskInput } from '../utils/safety'
import { cloudAccess, CloudError, sendCloudTurn } from './cloudAccess'
import type { AgentTurnRequest, AgentTurnResponse } from '../types/agent'

export const runAgentTurn = async (request: AgentTurnRequest, localOnly = false): Promise<AgentTurnResponse> => {
  if (isHighRiskInput(JSON.stringify(request))) return safetyResponse()
  if (!localOnly && request.userMessage.trim() && !request.forcePlan && request.userMessage !== '直接给我方案' && cloudAccess.getSnapshot().mode === 'cloud') {
    const { currentState, ...slots } = request.slots
    const question = request.expectedSlot && request.recentTurns.filter(t => t.role === 'assistant' && t.kind === 'question').pop()
    const recentTurns = question ? [{id:'last',role:'assistant',kind:'question',content:question.content,createdAt:0}] : []
    const result = await sendCloudTurn({ ...request, understandingVersion:2, slots, memoryContext: [], recentTurns })
    if (!isValidAgentResponse(result.data)) throw new CloudError('INVALID_RESPONSE')
    if (result.meta.source === 'fallback') throw new CloudError(result.meta.reason || 'UNAVAILABLE')
    return { ...result.data, source: result.meta.source === 'safety' ? 'safety' : result.simulated ? 'simulated' : 'model' }
  }
  return { ...buildFallbackAgentResponse(request), source: 'local' }
}
