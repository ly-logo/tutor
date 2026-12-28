/**
 * 智能辅导多智能体服务层
 * 封装 /tutor/agent/* 端点
 */
import { API } from '@/config/api'
import client from '@/api/client'
import { chatFetch } from '@/utils/chatFetch'

export interface AgentQueryRequest {
  question: string
  mode?: string
  has_image?: boolean
  knowledge_point_id?: string
  answer_mode?: string
  student_id?: string
  conversation_context?: string
}

export interface RouteDecision {
  routed_agent: string
  intent: string
  confidence: number
  from_keyword: boolean
  result: Record<string, unknown>
}

export interface SSEEvent {
  type: 'route' | 'token' | 'result' | 'done' | 'error'
  content?: string
  agent?: string
  intent?: string
}

/**
 * 非流式智能辅导查询
 */
export async function agentQuery(body: AgentQueryRequest): Promise<RouteDecision> {
  const res = await client.post(API.tutor.agentQuery, body)
  return res.data.data
}

/**
 * SSE 流式智能辅导
 * @param body 请求体
 * @param onToken 收到 token 回调
 * @param onRoute 收到路由决策回调
 * @param signal AbortController signal
 */
export async function agentStream(
  body: AgentQueryRequest,
  onToken: (text: string) => void,
  onRoute?: (agent: string, intent: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await chatFetch(API.tutor.agentStream, {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  })

  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const raw = line.slice(6).trim()
      if (!raw) continue

      try {
        const event: SSEEvent = JSON.parse(raw)
        if (event.type === 'route' && onRoute) {
          onRoute(event.agent || '', event.intent || '')
        } else if (event.type === 'token' && event.content) {
          onToken(event.content)
        } else if (event.type === 'done') {
          return
        }
      } catch {
        // skip malformed lines
      }
    }
  }
}

/**
 * 获取学情分析
 */
export async function getAnalysis(studentId: string) {
  const res = await client.get(API.tutor.agentAnalysis(studentId))
  return res.data.data
}

/**
 * 代码练习
 */
export async function codeExercise(body: {
  question: string
  sub_intent?: string
  knowledge_point?: string
  code_snippet?: string
  difficulty?: string
}) {
  const res = await client.post(API.tutor.agentCodeExercise, body)
  return res.data.data
}

/**
 * 多模态生成
 */
export async function multimodalGenerate(body: {
  topic: string
  diagram_type?: string
  content?: string
  question?: string
}) {
  const res = await client.post(API.tutor.agentMultimodalGenerate, body)
  return res.data.data
}

/**
 * 白板步骤校验
 */
export async function whiteboardValidate(body: {
  session_id: string
  step_index: number
  step_content: string
  expected_answer?: string
}) {
  const res = await client.post(API.tutor.agentWhiteboardValidate, body)
  return res.data.data
}