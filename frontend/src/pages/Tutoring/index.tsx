import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Button, Modal, message, Select } from 'antd'
import { RobotOutlined, SendOutlined, PlusOutlined, BulbOutlined, BookOutlined, PictureOutlined, ApartmentOutlined, EditOutlined, CopyOutlined, ReloadOutlined, ThunderboltOutlined, AimOutlined, UploadOutlined, FileTextOutlined, CloseOutlined, CheckCircleOutlined, CloseCircleOutlined, LoadingOutlined, VideoCameraOutlined, MenuOutlined, DeleteOutlined, LikeOutlined, LikeFilled, DislikeOutlined, DislikeFilled, MessageOutlined, ExclamationCircleOutlined, HistoryOutlined, SearchOutlined } from '@ant-design/icons'
import { API } from '@/config/api'
import client from '@/api/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePathStore } from '@/stores/usePathStore'
import { addCompletedKp, addWeakKp, recordTutorSession } from '@/lib/utils/tutorSync'
import CodeBlock from '@/components/Tutoring/CodeBlock'
import MermaidDiagram from '@/components/Tutoring/MermaidDiagram'
import KnowledgeGraphCard from '@/components/Tutoring/KnowledgeGraphCard'
import LearningStatusCard from '@/components/Tutoring/LearningStatusCard'
import ErrorBookPanel from '@/components/Tutoring/ErrorBookPanel'

const C = { primary: '#5a9e8e', ink: '#25584B', surface: '#f5f7f3', border: '#f0f4ef' }

type AnswerMode = 'direct' | 'guide' | 'video' | 'practice'
type StageKey = '识别' | '讲解' | '举例' | '练习' | '总结'
type Mastery = 'mastered' | 'learning' | 'unlearned'
const STAGES: StageKey[] = ['识别', '讲解', '举例', '练习', '总结']
// 后端状态机返回英文枚举，映射为中文阶段
const STAGE_EN: Record<string, StageKey> = { identify: '识别', explain: '讲解', example: '举例', practice: '练习', summary: '总结' }

interface Msg {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  created_at: number
  agent?: string
  stage?: StageKey
  topic?: string
  guideEntry?: boolean
  actions?: boolean
  errorBook?: boolean
  review?: boolean
  mindmap?: string
  /** 视频教学模式：微讲解视频脚本（场景+旁白+要点） */
  videoScript?: { title: string; duration_seconds: number; scenes: Array<{ index: number; duration: number; visual: string; narration: string; key_points: string[] }> }
  /** 知识图谱技能：本条气泡附带知识图谱卡片（气泡内渲染，不跳转） */
  kgCard?: boolean
  /** 解题白板技能：结构化分步解题（步骤卡片 + 逐步骤 AI 校验） */
  wbSolution?: { steps: Array<{ title: string; content: string }>; answer: string }
  /** 失败兜底：标记本条为错误气泡（红色样式），并携带可重试参数（同参重发） */
  error?: boolean
  retry?: { type: 'agent' | 'video'; question: string; skillType?: string }
  /** SSE 流式输出中（气泡尾部显示流式光标） */
  streaming?: boolean
}

/** 解题白板分步条目（AI 逐步骤校验） */
interface WbStep {
  id: string
  text: string
  isCorrect: boolean | null
  feedback: string
  suggestion: string
}

interface Session {
  id: string
  title: string
  messages: Msg[]
  created: number
}
const HKEY = 'tutor_sessions_v1'

const loadSessions = (): Session[] => {
  try { return JSON.parse(localStorage.getItem(HKEY) || '[]') } catch { return [] }
}
// 欢迎页示例问题：点击自动发送，分别命中 4 大能力链路（讲解/示意图/分步解题/知识图谱）
const presetQuestions = [
  { label: '讲解 Python 装饰器', query: '讲讲 Python 装饰器' },
  { label: '生成学习路径图', query: '给我生成 Python 学习路径流程图' },
  { label: '开启分步解题', query: '已知 f(x)=2x+1，求 f(3) 的值，请分步解题' },
  { label: '梳理知识图谱', query: '帮我梳理线性回归的知识图谱' },
]
const capabilityTags = ['图片答疑', '生成示意图', '解题白板', '知识图谱']
/** 技能标签（对齐豆包技能交互）：点击按钮 → 输入框上方出现胶囊标签 + 占位符切换，发送时携带 skill_type 强制后端走对应能力链路 */
type SkillKey = 'image' | 'diagram' | 'whiteboard' | 'kg'
const SKILL_META: Record<SkillKey, { label: string; icon: JSX.Element; placeholder: string; skillType: string }> = {
  image: { label: '图片答疑', icon: <PictureOutlined />, placeholder: '上传题目图片或输入问题，我来帮你解答', skillType: 'image' },
  diagram: { label: '生成示意图', icon: <ApartmentOutlined />, placeholder: '描述你想要的示意图内容，例如：Python学习路径流程图', skillType: 'diagram' },
  whiteboard: { label: '解题白板', icon: <BulbOutlined />, placeholder: '输入题目，开启交互式分步解题', skillType: 'whiteboard' },
  kg: { label: '知识图谱', icon: <BookOutlined />, placeholder: '输入知识点，生成对应的知识依赖图谱', skillType: 'knowledge_graph' },
}
const footerSkills = [
  { label: '图片答疑', icon: <PictureOutlined />, action: 'image' }, { label: '生成示意图', icon: <ApartmentOutlined />, action: 'diagram' },
  { label: '解题白板', icon: <BulbOutlined />, action: 'whiteboard' }, { label: '知识图谱', icon: <BookOutlined />, action: 'kg' },
  { label: '我的错题本', icon: <BookOutlined />, action: 'errorbook' },
]
const quickActions = [
  { label: '复制内容', icon: <CopyOutlined /> }, { label: '重新生成', icon: <ReloadOutlined /> }, { label: '举个例子', icon: <BulbOutlined /> },
  { label: '再出一题', icon: <AimOutlined /> }, { label: '收录错题本', icon: <BookOutlined /> },
]
const answerModes: { key: AnswerMode; label: string }[] = [
  { key: 'direct', label: '直接讲解' }, { key: 'guide', label: '引导模式' }, { key: 'video', label: '视频教学' },
]

/** 解题白板技能：结构化分步解题卡片（气泡内渲染，逐步骤 AI 校验绿/红高亮 + 提示） */
const WbSolutionCard: React.FC<{ solution: { steps: Array<{ title: string; content: string }>; answer: string } }> = ({ solution }) => {
  type CheckState = { status: 'checking' | 'ok' | 'fail'; feedback: string; suggestion: string }
  const [checks, setChecks] = useState<Record<number, CheckState>>({})
  const check = async (i: number) => {
    setChecks(p => ({ ...p, [i]: { status: 'checking', feedback: '', suggestion: '' } }))
    try {
      const res = await client.post(API.tutor.agent.whiteboardValidate, { session_id: `wb-${Date.now()}`, step_index: i, step_content: `${solution.steps[i].title}：${solution.steps[i].content}`, expected_answer: '' })
      const d = res.data?.data || {}
      setChecks(p => ({ ...p, [i]: { status: d.is_correct ? 'ok' : 'fail', feedback: d.feedback || '', suggestion: d.suggestion || '' } }))
    } catch {
      setChecks(p => ({ ...p, [i]: { status: 'fail', feedback: '校验请求失败，请重试', suggestion: '' } }))
    }
  }
  return (
    <div style={{ marginBottom: 6, borderRadius: 12, border: `1px solid ${C.primary}40`, background: `linear-gradient(90deg,${C.primary}12 0%,#fff 100%)`, padding: '10px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontSize: 13, fontWeight: 600, color: C.ink }}>
        <EditOutlined style={{ color: C.primary }} /> 分步解题 · 共 {solution.steps.length} 步
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {solution.steps.map((s, i) => {
          const c = checks[i]
          const bg = c?.status === 'ok' ? '#e8f5e9' : c?.status === 'fail' ? '#fff5f5' : '#fff'
          const border = c?.status === 'ok' ? '#66bb6a' : c?.status === 'fail' ? '#d46b5a' : C.border
          return (
            <div key={i} style={{ borderRadius: 10, border: `1px solid ${border}`, background: bg, padding: '8px 10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ flex: 1, fontSize: 12, color: C.ink, lineHeight: 1.7 }}>
                  <div style={{ fontWeight: 600, color: C.primary, marginBottom: 2 }}>{s.title}</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{s.content}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  {c?.status === 'ok' && <CheckCircleOutlined style={{ color: '#2e7d32', fontSize: 16 }} />}
                  {c?.status === 'fail' && <CloseCircleOutlined style={{ color: '#d46b5a', fontSize: 16 }} />}
                  {(!c || c.status === 'checking') && <Button size="small" loading={c?.status === 'checking'} onClick={() => check(i)} style={{ borderRadius: 8, borderColor: C.primary, color: C.primary, fontSize: 11, height: 22 }}>AI 校验</Button>}
                </div>
              </div>
              {c?.status === 'fail' && (c.feedback || c.suggestion) && (
                <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 8, background: '#ffecec', fontSize: 11, lineHeight: 1.6, color: '#8b3a2f' }}>
                  {c.feedback && <div>💡 <b>问题：</b>{c.feedback}</div>}
                  {c.suggestion && <div style={{ marginTop: 2 }}>🔧 <b>建议：</b>{c.suggestion}</div>}
                </div>
              )}
              {c?.status === 'ok' && <div style={{ marginTop: 4, fontSize: 11, color: '#2e7d32' }}>✅ 步骤正确，可继续下一步</div>}
            </div>
          )
        })}
      </div>
      {solution.answer && (
        <div style={{ marginTop: 8, fontSize: 12, color: C.ink, background: `${C.primary}10`, borderRadius: 8, padding: '6px 10px' }}>
          🎯 <b>最终答案：</b>{solution.answer}
        </div>
      )}
    </div>
  )
}

/** 会话列表相对时间：当天 HH:mm / 昨天 / M月D日（对齐挑战杯侧边栏时间展示） */
const relTime = (ts: number): string => {
  const d = new Date(ts), now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return '昨天'
  return d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

/** 技能加载态卡片（气泡内：spinner + 「正在生成中」文案，避免空白等待） */
const SkillLoadingCard: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: C.surface, borderRadius: 10, padding: '10px 14px', marginBottom: 6, border: `1px dashed ${C.border}` }}>
    <LoadingOutlined style={{ color: C.primary, fontSize: 14 }} />
    <span style={{ fontSize: 12, color: '#7a8a84' }}>{text}</span>
  </div>
)

/** 技能失败兜底卡片（气泡内：友好错误提示 + 重试按钮，禁止暴露原始接口报错） */
const SkillErrorCard: React.FC<{ text: string; onRetry: () => void }> = ({ text, onRetry }) => (
  <div style={{ background: '#fff5f5', borderRadius: 10, padding: '10px 14px', marginBottom: 6, border: '1px solid #ffd6d6' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#d46b5a' }}>
      <ExclamationCircleOutlined /> {text}
    </div>
    <button onClick={onRetry} style={{ marginTop: 8, borderRadius: 8, border: `1px solid ${C.primary}66`, background: '#fff', padding: '3px 12px', fontSize: 12, color: C.primary, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, transition: 'all .15s' }}>
      <ReloadOutlined /> 重试
    </button>
  </div>
)

const Tutoring: React.FC = () => {
  const [messages, setMessages] = useState<Msg[]>([])
  // 最新消息列表 ref（供流式完成后的联动逻辑读取，避免闭包旧值）
  const messagesRef = useRef<Msg[]>([])
  useEffect(() => { messagesRef.current = messages }, [messages])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [answerMode, setAnswerMode] = useState<AnswerMode>('direct')
  // 当前激活的技能标签（同一时间只激活一个，切换自动替换，× 关闭回到普通对话）
  const [activeSkill, setActiveSkill] = useState<SkillKey | null>(null)
  const [stageIdx, setStageIdx] = useState(0)
  const [sessions, setSessions] = useState<Session[]>(loadSessions)
  // 会话历史侧边栏（左侧可折叠）
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // 会话标题模糊搜索关键词
  const [sessionSearch, setSessionSearch] = useState('')
  // 当前激活会话 ID（切换不丢失：追踪当前对话归属，持久化 upsert 到该会话）
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const currentSessionIdRef = useRef<string | null>(null)
  const setCurrentSession = (id: string | null) => { currentSessionIdRef.current = id; setCurrentSessionId(id) }
  // 消息操作矩阵：AI 点赞/点踩（按消息 id 记录投票态）
  const [feedbackMap, setFeedbackMap] = useState<Record<string, 'like' | 'dislike'>>({})
  // 问题反馈弹窗
  const [feedbackModal, setFeedbackModal] = useState<{ open: boolean; msgId: string }>({ open: false, msgId: '' })
  const [feedbackText, setFeedbackText] = useState('')
  const [kgGraph, setKgGraph] = useState<{ topic: string; primary: string; primaryDescription?: string; prerequisites: { name: string; difficulty?: number; description?: string }[]; related: { name: string; difficulty?: number; description?: string }[] } | null>(null)
  const [kgLoading, setKgLoading] = useState(false)
  const [kgFailed, setKgFailed] = useState(false)
  const [mindmap, setMindmap] = useState<string | null>(null)
  const [mindmapLoading, setMindmapLoading] = useState(false)
  const [mindmapFailed, setMindmapFailed] = useState(false)
  const [guideModal, setGuideModal] = useState<{ open: boolean; question: string; steps: any[]; sessionId: string; current: number; wrong: number }>({ open: false, question: '', steps: [], sessionId: '', current: 0, wrong: 0 })
  const [guideInput, setGuideInput] = useState('')
  const [wbOpen, setWbOpen] = useState(false)
  // 上传面板 / 待发送附件 / 引导模式待输入主题
  const [uploadPanelOpen, setUploadPanelOpen] = useState(false)
  const [pendingFile, setPendingFile] = useState<{ name: string; size: number } | null>(null)
  const [guideAwaitingTopic, setGuideAwaitingTopic] = useState(false)
  // 解题白板：分步输入 + AI 逐步骤校验
  const [wbSteps, setWbSteps] = useState<WbStep[]>([])
  const [wbInput, setWbInput] = useState('')
  const [wbChecking, setWbChecking] = useState(false)
  const [errors, setErrors] = useState<any[]>([])
  const [showErrorBook, setShowErrorBook] = useState(false)
  const [errorFilter, setErrorFilter] = useState('')
  const [masteryMap, setMasteryMap] = useState<Record<string, Mastery>>({})
  const [reviewMd, setReviewMd] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(false)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)
  const topicRef = useRef('')
  // 上传内容（图片OCR结果/文件文本）注入对话上下文的暂存区
  const fileContextRef = useRef('')
  const imgInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { user } = useAuthStore()
  const studentId = user?.id || 'demo_student'
  // 本次辅导会话开始时间（用于计算学习时长 → 学习评估）
  const sessionStartRef = useRef(Date.now())
  // —— 实时学情悬浮卡：1s tick 驱动学习时长刷新，知识点/掌握度由消息与阶段实时派生 ——
  const [statusOpen, setStatusOpen] = useState(true)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  // —— 后继学习推荐（总结节点后推荐 1-2 个关联知识点，点击跳转讲解） ——
  const [recos, setRecos] = useState<string[]>([])
  // ref 镜像：供总结联动逻辑读取最新的图谱关联节点 / 画像掌握度（避免闭包旧值）
  const kgGraphRef = useRef<typeof kgGraph>(null)
  const masteryMapRef = useRef(masteryMap)
  useEffect(() => { kgGraphRef.current = kgGraph; masteryMapRef.current = masteryMap }, [kgGraph, masteryMap])
  // —— 响应式布局：窗口宽度 < 1200px 时侧边栏自动收起（不强制展开，用户仍可手动打开） ——
  const [winW, setWinW] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setWinW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  useEffect(() => { if (winW < 1200) setSidebarOpen(false) }, [winW])

  /** 跨模块联动：按知识点匹配学习路径节点（精确优先，其次双向包含模糊匹配） */
  const matchPathNode = (t: string) => {
    const path = usePathStore.getState().activePath
    if (!path?.nodes?.length) return undefined
    return path.nodes.find(n => n.name === t) || path.nodes.find(n => n.name && (t.includes(n.name) || n.name.includes(t)))
  }
  // 跨模块联动：知识点完成（练习通过/总结节点）→ 学习路径节点置为已完成 + 画像掌握度
  const completeTopic = (topic: string) => {
    const t = topic?.trim()
    if (!t) return
    addCompletedKp(t)
    const node = matchPathNode(t)
    if (node) usePathStore.getState().markNodeCompleted(node.name)
  }
  // 跨模块联动：进入练习阶段 → 学习路径节点置为进行中
  const progressTopic = (topic: string) => {
    const t = topic?.trim()
    if (!t) return
    const node = matchPathNode(t)
    if (node) usePathStore.getState().markNodeInProgress(node.name)
  }
  // 跨模块联动：记录一次辅导会话（时长/知识点覆盖/错题数 → 学习评估学情统计）
  const recordSession = (msgs: Msg[]) => {
    const kps = Array.from(new Set(msgs.filter(m => m.role === 'assistant' && m.topic).map(m => m.topic!)))
    recordTutorSession({
      id: currentSessionIdRef.current || `s-${Date.now()}`,
      title: msgs.find(m => m.role === 'user')?.content?.slice(0, 20) || '新会话',
      date: Date.now(),
      durationMin: Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 60000)),
      kps,
      errorCount: errors.length,
    })
  }

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight }, [messages, loading])

  const fetchErrors = useCallback(async () => {
    try {
      const res = await client.get(API.tutor.agent.errorBookList)
      setErrors(res.data?.data?.errors || [])
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { fetchErrors(); fetchMastery() }, [])
  // 跨模块联动：挂载时拉取激活学习路径，保证会话结束能匹配并更新节点状态
  useEffect(() => { usePathStore.getState().fetchActivePath(studentId) }, [])

  // 获取画像掌握度（mastered>=0.6 / learning>0 / unlearned），供知识图谱节点着色
  const fetchMastery = useCallback(async () => {
    try {
      const res = await client.get(API.portrait.detail(studentId))
      const d = res.data?.data || res.data || {}
      const vals = d.knowledge_level || d.knowledge_values || {}
      const map: Record<string, Mastery> = {}
      Object.entries(vals).forEach(([k, v]: any) => { const m = Number(v?.mastery ?? 0); map[k] = m >= 0.6 ? 'mastered' : m > 0 ? 'learning' : 'unlearned' })
      setMasteryMap(map)
    } catch { /* ignore */ }
  }, [studentId])

  const addErrorBook = useCallback(async (topic: string, question?: string, studentAnswer?: string) => {
    if (!topic) return
    try {
      const res = await client.post(API.tutor.agent.errorBook, { topic, question: question || '', student_answer: studentAnswer || '', correct_answer: '', error_type: 'concept', source: 'tutor' })
      if (res.data.success) {
        // 刷新错题本列表，并将薄弱知识点同步到画像（跨模块数据同步）
        addWeakKp(topic)
        await fetchErrors()
        client.post(API.portrait.chat, { student_id: studentId, course: 'machine_learning', messages: [{ role: 'user', content: `我在「${topic}」上出错了（${question || '概念不清'}），请把「${topic}」标记为我当前最薄弱的知识点并更新画像。` }], stream: false }).catch(() => { /* ignore */ })
      }
    } catch { /* ignore */ }
  }, [fetchErrors, studentId])

  /** 持久化当前会话（按 currentSessionId upsert：已存在则更新消息，否则新建；本地存储刷新不丢失） */
  const persistMessages = useCallback((msgs: Msg[]) => {
    let id = currentSessionIdRef.current
    if (!id) { id = `s-${Date.now()}`; currentSessionIdRef.current = id; setCurrentSessionId(id); sessionStartRef.current = Date.now() }
    setSessions(prev => {
      const title = msgs.find(m => m.role === 'user')?.content?.slice(0, 20) || '新会话'
      const existing = prev.find(s => s.id === id)
      const next = existing
        ? prev.map(s => s.id === id ? { ...s, messages: msgs } : s)
        : [{ id, title, messages: msgs, created: Date.now() }, ...prev]
      const capped = next.slice(0, 30)
      try { localStorage.setItem(HKEY, JSON.stringify(capped)) } catch { /* 存储满时忽略 */ }
      return capped
    })
  }, [])

  // 消息变化即持久化当前会话（覆盖用户提问/AI 回答/引导/视频等所有气泡，切换会话不丢失）
  useEffect(() => {
    if (messages.length === 0) return
    if (!messages.some(m => m.role === 'user')) return
    persistMessages(messages)
  }, [messages, persistMessages])

  /** 新建会话：当前会话已持久化，清空进入空白对话 */
  const newSession = () => {
    setCurrentSession(null)
    setMessages([])
    setInput('')
    setActiveSkill(null)
    setKgGraph(null); setKgFailed(false); setMindmap(null); setMindmapFailed(false); setStageIdx(0)
    setRecos([])
    sessionStartRef.current = Date.now() // 重置学习时长计时
  }

  /** 删除单条会话（带确认提示；删的是当前会话则回到空白对话） */
  const deleteSession = (id: string) => {
    Modal.confirm({
      title: '删除该会话？',
      content: '删除后无法恢复，确定要删除这条历史会话吗？',
      okText: '删除', okType: 'danger', cancelText: '取消',
      onOk: () => {
        setSessions(prev => {
          const next = prev.filter(s => s.id !== id)
          try { localStorage.setItem(HKEY, JSON.stringify(next)) } catch { /* ignore */ }
          return next
        })
        if (currentSessionIdRef.current === id) { setCurrentSession(null); setMessages([]) }
        message.success('会话已删除')
      },
    })
  }

  /** 清空所有会话（二次确认；清空后回到空白对话） */
  const clearAllSessions = () => {
    if (sessions.length === 0) { message.info('暂无会话可清空'); return }
    Modal.confirm({
      title: '清空所有会话？',
      content: `将删除全部 ${sessions.length} 条历史会话，且无法恢复。确定继续吗？`,
      okText: '清空全部', okType: 'danger', cancelText: '取消',
      onOk: () => {
        setSessions([])
        try { localStorage.setItem(HKEY, '[]') } catch { /* ignore */ }
        setCurrentSession(null)
        setMessages([])
        setSessionSearch('')
        message.success('已清空全部会话')
      },
    })
  }

  /** 删除单条消息（二次确认；仅移除当前消息，不影响会话其他内容） */
  const deleteMessage = (m: Msg) => {
    Modal.confirm({
      title: '删除这条消息？',
      content: '删除后该消息将从对话中移除，不影响会话其他内容。',
      okText: '删除', okType: 'danger', cancelText: '取消',
      onOk: () => {
        setMessages(prev => prev.filter(x => x.id !== m.id))
        message.success('消息已删除')
      },
    })
  }

  const push = (m: Msg | Msg[]) => setMessages(prev => [...prev, ...(Array.isArray(m) ? m : [m])])

  const fetchKg = async (topic: string) => {
    setKgLoading(true)
    setKgFailed(false)
    try {
      const res = await client.get(API.kg.subgraph(topic))
      const d = res.data?.data || {}
      const nodes: any[] = d.nodes || []
      const edges: any[] = d.edges || []
      const targetId: string = d.target_node_id || ''
      const nameOf = (id: string) => nodes.find(n => n.node_id === id)?.name || id
      if (!targetId || nodes.length === 0) { setKgFailed(true); return }
      // 从目标节点沿 edges 反向 BFS（source 是 target 的前置），得到前置链
      const prereqOf: Record<string, string[]> = {}
      edges.forEach(e => { (prereqOf[e.target] ||= []).push(e.source) })
      const chain: string[] = []
      const seen = new Set<string>([targetId])
      let frontier = [targetId]
      while (frontier.length > 0) {
        const next: string[] = []
        frontier.forEach(id => {
          ;(prereqOf[id] || []).forEach(p => {
            if (!seen.has(p)) { seen.add(p); chain.push(p); next.push(p) }
          })
        })
        frontier = next
      }
      chain.reverse() // 由远及近排序（最远的前置在最前）
      const chainIds = new Set(chain)
      const related = nodes.filter(n => n.node_id !== targetId && !chainIds.has(n.node_id)).slice(0, 4)
      setKgGraph({
        topic,
        primary: nameOf(targetId),
        primaryDescription: nodes.find(n => n.node_id === targetId)?.description,
        prerequisites: chain.map(id => { const n = nodes.find(x => x.node_id === id); return { name: n?.name || id, difficulty: n?.difficulty, description: n?.description } }),
        related: related.map(n => ({ name: n.name || n.node_id, difficulty: n.difficulty, description: n.description })),
      })
    } catch { setKgFailed(true) } finally { setKgLoading(false) }
  }

  const fetchMindmap = async (topic: string) => {
    setMindmapLoading(true)
    setMindmapFailed(false)
    try {
      const res = await client.post(API.tutor.mindmap, { topic })
      const d = res.data?.data || {}
      const text = String(d.mindmap_code || d.mindmap || d.result || d.content || '').trim()
      if (text) setMindmap(text)
      else setMindmapFailed(true)
    } catch {
      // 失败兜底：标记失败，气泡内显示友好错误 + 重试（不暴露原始报错）
      setMindmapFailed(true)
    } finally { setMindmapLoading(false) }
  }

  // 跨模块数据同步：拉取学习路径并同步阶段索引 + 刷新画像掌握度
  const syncAfterResponse = async () => {
    try {
      const res = await client.get(API.path.active(studentId))
      const p = res.data?.data || {}
      const stageStr = String(p.current_stage || p.stage || p.phase || '')
      const st = STAGE_EN[stageStr] || STAGES.find(s => stageStr.includes(s))
      if (st) setStageIdx(STAGES.indexOf(st))
    } catch { /* ignore */ }
    fetchMastery()
  }

  // 视频教学：调用真实视频脚本生成（多模态 Agent），渲染场景卡片
  const generateVideo = async (text: string) => {
    const aMsgId = `a-${Date.now()}`
    setLoading(true)
    try {
      const res = await client.post(API.tutor.agent.multimodalGenerate, { topic: text, diagram_type: 'flow_chart', content: '', question: text })
      const d = res.data?.data || {}
      const vs = d.video_script
      if (d.success && vs) {
        topicRef.current = text
        push({ id: aMsgId, role: 'assistant', content: `已为「${text}」生成微讲解视频脚本，共 ${vs.scenes?.length || 0} 个场景，每个场景的画面与旁白如下：`, created_at: Date.now(), agent: 'multimodal', stage: '讲解', topic: text, videoScript: vs, actions: true })
      } else {
        const list = Array.isArray(d.fallback_checklist) ? d.fallback_checklist.join('\n') : ''
        push({ id: aMsgId, role: 'assistant', content: `视频脚本生成失败，已降级为图文学习清单：\n${list || '1. 理解核心定义\n2. 掌握关键公式/步骤\n3. 完成相关练习题'}`, created_at: Date.now(), actions: true })
      }
    } catch {
      push({ id: aMsgId, role: 'assistant', content: '视频脚本生成失败，请稍后再试', created_at: Date.now(), actions: true, error: true, retry: { type: 'video', question: text } })
    } finally {
      setLoading(false)
    }
  }

  /** 核心请求：把问题发给多智能体主路由。skillType 非空时强制后端走对应能力链路（技能标签/自然语言意图） */
  /** 后继学习推荐：优先取知识图谱关联节点，其次画像中未掌握知识点，过滤本次已覆盖，取 1-2 个 */
  const buildRecos = (topic: string): string[] => {
    const covered = new Set(messagesRef.current.filter(m => m.role === 'assistant' && m.topic).map(m => m.topic!))
    covered.add(topic)
    const mm = masteryMapRef.current
    const fromKg = (kgGraphRef.current?.related || []).map(r => r.name).filter(n => n && !covered.has(n) && mm[n] !== 'mastered')
    const fromPortrait = Object.keys(mm).filter(k => mm[k] !== 'mastered' && !covered.has(k) && !fromKg.includes(k))
    const list = [...fromKg, ...fromPortrait].slice(0, 2)
    if (list.length === 0) list.push(`${topic} · 进阶拓展`)
    return list
  }
  /** 流式完成后的阶段联动（与非流式链路保持一致：路径/图谱/思维导图/总结记录） */
  const afterAgentResponse = (stage: StageKey | undefined, topic: string, isKg = false) => {
    if (stage) setStageIdx(STAGES.indexOf(stage))
    syncAfterResponse()
    if (stage === '练习') progressTopic(topic)
    if (stage === '讲解' || isKg) { fetchKg(topic); if (stage === '讲解') fetchMindmap(topic) }
    if (stage === '总结') {
      completeTopic(topic)
      recordSession(messagesRef.current)
      setRecos(buildRecos(topic)) // 后继学习推荐：总结节点后自动推荐关联知识点
      push({ id: `rv-${Date.now()}`, role: 'system', content: '本阶段讲解已完成，可生成复习讲义巩固所学。', created_at: Date.now(), review: true })
      client.get(API.assessment.detail(studentId)).catch(() => { /* ignore */ })
    }
  }

  /** 非流式请求（技能链路：示意图/白板/知识图谱/图片答疑需要结构化数据，保持整段返回） */
  const askAgentBlocking = async (raw: string, skillType: string, aMsgId: string) => {
    try {
      const res = await client.post(API.tutor.agent.query, { question: raw, answer_mode: 'direct', skill_type: skillType || null })
      const d = res.data
      if (d.success) {
        const r = d.data?.result || {}
        let content = String(r.content || r.answer || d.data?.answer || '')
        // 多模态路由返回 mermaid_code（示意图/思维导图代码），包成 mermaid 围栏交给 MermaidDiagram 渲染
        const mermaidCode = String(r.mermaid_code || '').trim()
        const isMindmap = skillType === 'mindmap' || d.data?.intent === 'generate_mindmap'
        if (!content && mermaidCode) content = `${isMindmap ? '已生成思维导图' : '已生成示意图'}（Mermaid 渲染）：\n\n\`\`\`mermaid\n${mermaidCode}\n\`\`\``
        const agent = d.data?.routed_agent
        const stageStr = String(r.state || '')
        const stage = STAGE_EN[stageStr] || STAGES.find(s => stageStr.includes(s))
        // 知识图谱技能/意图：本条气泡附带图谱卡片（topic 优先用识别出的知识点，否则用原始输入）
        const isKg = skillType === 'knowledge_graph' || d.data?.intent === 'knowledge_graph'
        const topic = isKg ? (r.knowledge_point || raw) : (r.knowledge_point || d.data?.intent || raw)
        topicRef.current = topic
        // 解题白板技能：结构化分步解题（前端渲染步骤卡片 + 逐步骤 AI 校验）
        const wbSolution = Array.isArray(r.steps) && r.steps.length > 0 ? { steps: r.steps, answer: String(r.answer || '') } : undefined
        const aMsg: Msg = { id: aMsgId, role: 'assistant', content, created_at: Date.now(), agent, stage, topic, actions: true, kgCard: isKg || undefined, wbSolution }
        push(aMsg)
        afterAgentResponse(stage, topic, isKg)
      } else {
        // 失败兜底：友好文案 + 重试（不暴露原始接口报错）
        push({ id: aMsgId, role: 'assistant', content: 'AI 暂时无法回答，请稍后再试', created_at: Date.now(), actions: true, error: true, retry: { type: 'agent', question: raw, skillType } })
      }
    } catch {
      push({ id: aMsgId, role: 'assistant', content: '网络异常，AI 暂时无法回答，请稍后再试', created_at: Date.now(), actions: true, error: true, retry: { type: 'agent', question: raw, skillType } })
    } finally {
      setLoading(false)
    }
  }

  /** SSE 流式请求（普通问答：逐 token 增量渲染，替代整段一次性弹出） */
  const askAgentStream = async (raw: string, aMsgId: string) => {
    let streamMeta: { knowledge_point?: string; state?: string } | null = null
    let pushed = false
    try {
      const token = sessionStorage.getItem('access_token') || ''
      const res = await fetch(API.tutor.agent.stream, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ question: raw, answer_mode: 'direct' }),
      })
      if (!res.ok || !res.body) throw new Error('stream http ' + res.status)
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let content = ''
      let lastFlush = 0
      // 节流刷新气泡内容（50ms 一批，避免高频 setState 抖动）
      const flushContent = (force = false) => {
        const now = Date.now()
        if (!force && now - lastFlush < 50) return
        lastFlush = now
        const snapshot = content
        setMessages(prev => prev.map(m => (m.id === aMsgId ? { ...m, content: snapshot } : m)))
      }
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let idx: number
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const evtRaw = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 2)
          const line = evtRaw.split('\n').find(l => l.startsWith('data: '))
          if (!line) continue
          let evt: any = null
          try { evt = JSON.parse(line.slice(6)) } catch { continue }
          if (!evt || typeof evt !== 'object') continue
          if (evt.type === 'meta') {
            streamMeta = evt
            const stage = STAGE_EN[evt.state] || undefined
            const topic = evt.knowledge_point || raw
            topicRef.current = topic
            push({ id: aMsgId, role: 'assistant', content: '', created_at: Date.now(), stage, topic, streaming: true })
            pushed = true
            if (stage) setStageIdx(STAGES.indexOf(stage))
          } else if (evt.type === 'token') {
            content += String(evt.content || '')
            if (!pushed) {
              push({ id: aMsgId, role: 'assistant', content: '', created_at: Date.now(), streaming: true })
              pushed = true
            }
            flushContent()
          }
        }
      }
      // 流式结束：定稿气泡（清流式标记 + 启用操作按钮 + 阶段联动）
      const stage = STAGE_EN[streamMeta?.state || ''] || undefined
      const topic = streamMeta?.knowledge_point || raw
      if (!content.trim()) {
        setMessages(prev => prev.map(m => (m.id === aMsgId
          ? { ...m, content: 'AI 暂时无法回答，请稍后再试', streaming: false, actions: true, error: true, retry: { type: 'agent', question: raw } }
          : m)))
      } else {
        setMessages(prev => prev.map(m => (m.id === aMsgId ? { ...m, content, stage, topic, streaming: false, actions: true } : m)))
        afterAgentResponse(stage, topic)
      }
    } catch {
      if (!pushed) {
        push({ id: aMsgId, role: 'assistant', content: '网络异常，AI 暂时无法回答，请稍后再试', created_at: Date.now(), actions: true, error: true, retry: { type: 'agent', question: raw } })
      } else {
        setMessages(prev => prev.map(m => (m.id === aMsgId ? { ...m, streaming: false, actions: true, error: true, retry: { type: 'agent', question: raw } } : m)))
      }
    } finally {
      setLoading(false)
    }
  }

  const askAgent = async (raw: string, skillType?: string) => {
    const aMsgId = `a-${Date.now()}`
    setLoading(true)
    // 技能链路保持非流式（需要 mermaid_code/steps 等结构化字段）；普通问答走 SSE 流式渲染
    if (skillType) await askAgentBlocking(raw, skillType, aMsgId)
    else await askAgentStream(raw, aMsgId)
  }

  const send = async (question?: string, mode?: AnswerMode) => {
    const raw = (question ?? input).trim()
    if (!raw || loading) return
    const qm = mode ?? answerMode
    // 注入已上传文件/图片识别内容到本次提问
    const attach = fileContextRef.current
    fileContextRef.current = ''
    setPendingFile(null)
    const text = attach ? `${raw}\n\n${attach}` : raw
    setInput('')
    const userMsg: Msg = { id: `u-${Date.now()}`, role: 'user', content: raw, created_at: Date.now() }
    push(userMsg)
    // 引导模式：尚未确定主题时，第一条输入即主题 → 直接开启苏格拉底引导会话
    if (qm === 'guide' && guideAwaitingTopic) {
      setGuideAwaitingTopic(false)
      startGuide(raw)
      return
    }
    // 视频教学模式：走真实视频脚本生成逻辑
    if (qm === 'video') {
      generateVideo(raw)
      return
    }
    // 技能模式：携带 skill_type 强制后端走对应能力链路，保证输出格式匹配前端渲染
    const skillType = activeSkill ? SKILL_META[activeSkill].skillType : undefined
    // 持久化由 messages 变化 effect 自动完成（含 AI 回答），无需手动 persist
    await askAgent(text, skillType)
  }

  const lastAssistant = () => messages.filter(m => m.role === 'assistant').slice(-1)[0]

  const copyContent = (m: Msg) => {
    navigator.clipboard?.writeText(m.content).then(() => message.success('已复制到剪贴板')).catch(() => message.error('复制失败'))
  }
  const resend = () => { const q = messages.filter(m => m.role === 'user').slice(-1)[0]; if (q) send(q.content, answerMode) }
  const followUp = (action: string) => {
    const m = lastAssistant()
    const t = m?.topic || topicRef.current || '这个知识点'
    const map: Record<string, string> = {
      '重新生成': `请重新完整讲解「${t}」`,
      '举个例子': `请为「${t}」举一个具体、贴近生活的例子`,
      '再出一题': `请针对「${t}」再出一道练习题并给出解析`,
    }
    if (action === '复制内容') copyContent(m!)
    else if (action === '收录错题本') { addErrorBook(t); push({ id: `eb-${Date.now()}`, role: 'system', content: `已将「${t}」收录到错题本，共 ${errors.length + 1} 道错题。`, created_at: Date.now(), errorBook: true }) }
    else send(map[action], answerMode)
  }
  /** 点击后继学习推荐 → 跳转讲解（同步学习路径节点为进行中，强化路径联动） */
  const jumpReco = (name: string) => {
    progressTopic(name)
    send(name)
  }

  const startGuide = async (question: string) => {
    try {
      const res = await client.post(API.tutor.guide.start, { question, question_type: 'concept', knowledge_points: [], hint_intensity: 0.6 })
      const d = res.data?.data || res.data || {}
      // 后端返回 {session_id, current_step, total_steps, prompt, hint}，后续步骤由 submit 的 next_step 逐步下发
      setGuideModal({ open: true, question, steps: [{ step_id: d.current_step || 1, question: d.prompt || d.first_question || '请先思考一下这个问题…' }], sessionId: d.session_id || `g-${Date.now()}`, current: 0, wrong: 0 })
      push({ id: `g-${Date.now()}`, role: 'system', content: '已开启苏格拉底引导会话，请在弹窗中逐步作答，连错 3 次将自动切换为直接讲解。', created_at: Date.now(), guideEntry: true })
    } catch { message.error('引导会话创建失败') }
  }

  const onModeChange = (m: AnswerMode) => {
    setAnswerMode(m)
    if (m === 'guide') {
      if (topicRef.current) {
        // 切换即启动苏格拉底引导引擎（阶梯式提问，答对才推进）
        startGuide(topicRef.current)
      } else {
        setGuideAwaitingTopic(true)
        push({ id: `gm-${Date.now()}`, role: 'system', content: '引导模式已开启：请输入想学习的知识点，我将开始苏格拉底式阶梯提问（答对才推进，连错 3 次自动转为直接讲解）。', created_at: Date.now(), guideEntry: true })
      }
    } else if (m === 'video') {
      setGuideAwaitingTopic(false)
      push({ id: `vm-${Date.now()}`, role: 'system', content: '视频教学已开启：请输入知识点，我将生成微讲解视频脚本（分场景画面 + 旁白 + 要点）。', created_at: Date.now() })
    } else {
      setGuideAwaitingTopic(false)
    }
  }

  // —— 全局快捷键：Ctrl+N 新建会话 / Ctrl+1/2/3 切换辅导模式 / Ctrl+B 打开错题本（ref 持有最新闭包，输入框聚焦时同样生效） ——
  const shortcutRef = useRef<{ newSession: () => void; onModeChange: (m: AnswerMode) => void; openErrorBook: () => void }>({ newSession: () => { }, onModeChange: () => { }, openErrorBook: () => { } })
  useEffect(() => {
    shortcutRef.current = { newSession, onModeChange, openErrorBook: () => { fetchErrors(); setShowErrorBook(true) } }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'n') { e.preventDefault(); shortcutRef.current.newSession() }
      else if (k === '1') { e.preventDefault(); shortcutRef.current.onModeChange('direct') }
      else if (k === '2') { e.preventDefault(); shortcutRef.current.onModeChange('guide') }
      else if (k === '3') { e.preventDefault(); shortcutRef.current.onModeChange('video') }
      else if (k === 'b') { e.preventDefault(); shortcutRef.current.openErrorBook() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const submitGuide = async () => {
    const { sessionId, steps, current } = guideModal
    if (!guideInput.trim()) { message.info('请先写下你的思考'); return }
    try {
      const res = await client.post(API.tutor.guide.submit, { session_id: sessionId, step_id: steps[current]?.step_id, user_answer: guideInput })
      const d = res.data?.data || {}
      // 缺失 is_correct 字段时默认判错（不得默认判对）；真实判断可能藏在 feedback 的嵌套 JSON 里，优先解析
      let isCorrect = d.is_correct === true
      let feedbackText = String(d.feedback || '')
      const fenceMatch = feedbackText.match(/```(?:json)?\s*([\s\S]*?)```/)
      if (fenceMatch) {
        try {
          const inner = JSON.parse(fenceMatch[1])
          if (typeof inner.is_correct === 'boolean') isCorrect = inner.is_correct
          if (inner.feedback) feedbackText = String(inner.feedback)
        } catch { /* 保留原始 feedback */ }
      }
      const shouldAdvance = d.should_advance !== false
      push({ id: `gs-${Date.now()}`, role: 'user', content: guideInput, created_at: Date.now() })
      if (!isCorrect) {
        // 联动②：苏格拉底引导答错 → 该知识点记入薄弱点（同步到我的画像）
        addWeakKp(guideModal.question.slice(0, 30))
        // 答错：不推进步骤，只显示提示，让学生重答
        const wrong = guideModal.wrong + 1
        setGuideModal(g => ({ ...g, wrong }))
        push({ id: `ga-${Date.now()}`, role: 'assistant', content: feedbackText || '思路还差一点，换个角度再想想。', created_at: Date.now() })
        if (wrong >= 3) {
          // 苏格拉底降级过渡：提示 → 关闭引导 → 切换直接讲解 → 1.5s 后自动重发原题
          const q = guideModal.question
          push({ id: `gd-${Date.now()}`, role: 'system', content: '💡 看起来这个知识点对你有些难度，没关系，让我直接给你讲清楚吧～切换到直接讲解模式', created_at: Date.now() })
          setGuideModal(g => ({ ...g, open: false }))
          setAnswerMode('direct')
          message.info('连续 3 次未答对，已切换为直接讲解模式')
          setTimeout(() => send(q, 'direct'), 1500)
        }
      } else {
        // 答对：推进下一步（next_step 逐步下发，steps 数组动态增长）或完成
        const nextPrompt = d.next_step?.prompt
        if (shouldAdvance && nextPrompt) {
          setGuideModal(g => ({ ...g, steps: [...g.steps, { step_id: d.next_step?.step_id ?? g.steps.length + 1, question: nextPrompt }], current: g.current + 1, wrong: 0 }))
          push({ id: `ga-${Date.now()}`, role: 'assistant', content: `✅ ${feedbackText || '回答正确！'}\n\n${nextPrompt}`, created_at: Date.now() })
        } else {
          setGuideModal(g => ({ ...g, open: false }))
          push({ id: `ga-${Date.now()}`, role: 'assistant', content: `✅ ${feedbackText || '回答正确！引导完成，思路已经很清晰了。'}`, created_at: Date.now() })
          // 联动①：引导全部答对完成 → 该知识点视为掌握（同步到学习路径/画像）
          completeTopic(guideModal.question.slice(0, 30))
          message.success('苏格拉底引导完成')
        }
      }
      setGuideInput('')
    } catch { message.error('提交失败，请重试') }
  }

  // 复习讲义导出为 PDF：新开窗口写入格式化 HTML 后调用 window.print()
  const exportReviewPdf = (md: string, filename: string) => {
    const win = window.open('', '_blank')
    if (!win) { message.error('无法打开打印窗口，请允许弹出式窗口后重试'); return }
    const esc = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const html = esc
      .replace(/^### (.+)$/gm, '<h3>$1</h3>')
      .replace(/^## (.+)$/gm, '<h2>$1</h2>')
      .replace(/^# (.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/^---$/gm, '<hr/>')
      .replace(/\n/g, '<br/>')
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${filename}</title><style>body{font-family:'Microsoft YaHei',Arial,sans-serif;max-width:720px;margin:20px auto;padding:0 16px;color:#25584B;line-height:1.8;font-size:14px}h1{color:#5a9e8e;font-size:22px}h2{color:#5a9e8e;border-bottom:1px solid #eee;padding-bottom:4px}h3{color:#4a6a62;font-size:15px}hr{border:none;border-top:1px solid #eee;margin:12px 0}@media print{body{margin:0}}</style></head><body>${html}</body></html>`)
    win.document.close()
    setTimeout(() => win.print(), 300)
  }

  // 下载 Markdown 文件（复习讲义 / 错题本共用）
  const downloadMd = (name: string, text: string) => {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
  }

  const generateReview = async () => {
    // 从当前会话消息记录中抽出真实内容
    const topics = Array.from(new Set(messages.filter(m => m.role === 'assistant' && m.topic).map(m => m.topic!)))
    const userQuestions = messages.filter(m => m.role === 'user').map(m => m.content)
    const aiAnswers = messages.filter(m => m.role === 'assistant' && m.content).map(m => m.content.slice(0, 200))
    const guideSteps = messages.filter(m => m.guideEntry).length
    const errorTopics = errors.map(e => e.topic)

    // 构建结构化讲义（不调用后端，纯前端聚合）
    const md = `# 复习讲义\n\n生成时间：${new Date().toLocaleString('zh-CN')}\n\n---\n\n## 一、本次辅导涉及的知识点\n${topics.map((t, i) => `${i + 1}. ${t}`).join('\n') || '（未记录）'}\n\n## 二、本次提问的问题\n${userQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n') || '（无）'}\n\n## 三、核心内容摘要\n${aiAnswers.map((a, i) => `### ${i + 1}. ${topics[i] || '主题'}\n${a}${a.length >= 200 ? '...' : ''}`).join('\n\n') || '（无）'}\n\n## 四、苏格拉底引导步骤\n- 引导次数：${guideSteps} 次\n\n## 五、错题本（${errorTopics.length} 题）\n${errorTopics.map((e, i) => `${i + 1}. ${e}`).join('\n') || '（无错题）'}\n\n---\n*本讲义由智能辅导系统自动生成，基于本次会话的真实交互记录。*\n`

    // 导出 Markdown 文件
    downloadMd(`复习讲义_${topics[0] || 'session'}_${Date.now()}.md`, md)
    setReviewMd(md)

    push({ id: `rv-${Date.now()}`, role: 'system', content: `复习讲义已生成并导出，包含 ${topics.length} 个知识点、${userQuestions.length} 个提问、${errorTopics.length} 道错题。`, created_at: Date.now(), review: true })
  }

  // 会话导出 Markdown：结构化包含 知识点 / 问答记录 / 错题汇总
  const exportSession = (s: Session) => {
    const topics = Array.from(new Set(s.messages.filter(m => m.role === 'assistant' && m.topic).map(m => m.topic!)))
    const qa = s.messages.filter(m => m.role === 'user' || (m.role === 'assistant' && m.content))
    const clip = (t: string, n = 600) => (t.length > n ? t.slice(0, n) + '…' : t)
    const sessionErrors = errors.filter(e => topics.includes(e.topic))
    const md = [
      `# 辅导会话导出：${s.title}`,
      '',
      `- 会话开始：${new Date(s.created).toLocaleString('zh-CN')}`,
      `- 导出时间：${new Date().toLocaleString('zh-CN')}`,
      `- 消息总数：${s.messages.length} 条`,
      '',
      '---',
      '',
      '## 一、知识点覆盖',
      topics.length ? topics.map((t, i) => `${i + 1}. ${t}`).join('\n') : '（本会话未记录知识点）',
      '',
      '## 二、问答记录',
      ...qa.map((m, i) => {
        const head = m.role === 'user' ? `### ${i + 1}. 提问` : `### ${i + 1}. AI 回答${m.stage ? `（${m.stage}）` : ''}`
        return `${head}\n\n${clip(m.content)}`
      }),
      '',
      '## 三、错题汇总（' + sessionErrors.length + ' 题）',
      sessionErrors.length
        ? sessionErrors.map((e, i) => `${i + 1}. **${e.topic}**\n   - 题目：${e.question || '（未记录原题）'}`).join('\n')
        : '（本会话相关知识点暂无错题）',
      '',
      '---',
      '*本文件由智能辅导系统自动导出。*',
    ].join('\n')
    downloadMd(`辅导会话_${s.title.slice(0, 12)}_${new Date().toISOString().slice(0, 10)}.md`, md)
    message.success('会话已导出为 Markdown 文件')
  }

  // 错题导出 Markdown
  const exportErrorsMd = () => {
    const list = errorFilter ? errors.filter(e => e.topic === errorFilter) : errors
    const md = `# 我的错题本\n\n导出时间：${new Date().toLocaleString('zh-CN')}\n\n---\n\n${list.map((e, i) => `## ${i + 1}. ${e.topic}\n\n- 题目：${e.question || '（无）'}\n- 录入时间：${e.created_at || '—'}\n`).join('\n') || '（暂无错题）'}\n`
    downloadMd(`我的错题本_${Date.now()}.md`, md)
    message.success(`已导出 ${list.length} 道错题`)
  }

  // 错题重讲：直接发送该知识点重新讲解
  const explainError = (e: any) => {
    setShowErrorBook(false)
    send(e.topic)
  }

  // 错题重做闭环：出题 → 学生作答 → 点「验证答案」AI 校验 → 答对才移除错题 + 同步画像掌握度
  const pendingRedoRef = useRef<{ errorId: string; topic: string } | null>(null)
  const [verifying, setVerifying] = useState(false)

  const redoError = async (e: any) => {
    setShowErrorBook(false)
    pendingRedoRef.current = { errorId: String(e.id), topic: e.topic }
    push({ id: `rd-${Date.now()}`, role: 'system', content: `开始重做「${e.topic}」：请回答下面的练习题，作答后点击输入框旁的「验证答案」。答对该题后会自动从错题本移除并更新画像掌握度。`, created_at: Date.now() })
    setAnswerMode('direct')
    await send(`请出一道「${e.topic}」的练习题（题目+参考答案+解析）`, 'direct')
  }

  const verifyRedo = async () => {
    const p = pendingRedoRef.current
    if (!p || verifying) return
    const msgs = messagesRef.current
    const userAns = [...msgs].reverse().find(m => m.role === 'user')?.content || ''
    if (!userAns.trim()) { message.warning('请先作答，再点「验证答案」'); return }
    const qMsg = [...msgs].reverse().find(m => m.role === 'assistant' && (m.content || '').includes('练习'))
    setVerifying(true)
    try {
      const res = await client.post(API.tutor.agent.whiteboardValidate, {
        session_id: `redo-${Date.now()}`,
        step_index: 0,
        step_content: userAns,
        expected_answer: (qMsg?.content || '').slice(0, 800),
      })
      const d = res.data?.data || {}
      if (d.is_correct) {
        // 答对：移除错题 + 同步画像掌握度（知识点转已掌握）
        await client.delete(`${API.tutor.agent.errorBook}/${p.errorId}`)
        addCompletedKp(p.topic)
        fetchMastery()
        fetchErrors()
        pendingRedoRef.current = null
        push({ id: `ok-${Date.now()}`, role: 'system', content: `✅ 「${p.topic}」回答正确！该错题已从错题本移除，画像掌握度已更新。`, created_at: Date.now(), errorBook: true })
        message.success('回答正确，错题已移除')
      } else {
        push({ id: `ng-${Date.now()}`, role: 'assistant', content: `❌ 这次回答还不正确。\n${d.feedback || '请参考解析重新思考。'}\n${d.suggestion ? '建议：' + d.suggestion : ''}\n再试一次，作答后点「验证答案」。`, created_at: Date.now() })
      }
    } catch {
      message.error('校验失败，请重试')
    } finally {
      setVerifying(false)
    }
  }

  const startWhiteboard = () => { setWbSteps([]); setWbInput(''); setWbOpen(true) }
  const wbPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const wbDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true; lastPointRef.current = wbPos(e); e.currentTarget.setPointerCapture(e.pointerId)
  }
  const wbMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return
    const ctx = canvasRef.current.getContext('2d')!
    const p = wbPos(e)
    ctx.strokeStyle = '#5a9e8e'; ctx.lineWidth = 3; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(lastPointRef.current!.x, lastPointRef.current!.y); ctx.lineTo(p.x, p.y); ctx.stroke()
    lastPointRef.current = p
  }
  const wbUp = () => { drawingRef.current = false }

  // —— 解题白板：分步输入 + AI 逐步骤校验 ——
  const addWbStep = () => {
    const t = wbInput.trim()
    if (!t) return
    setWbSteps(prev => [...prev, { id: `s-${Date.now()}`, text: t, isCorrect: null, feedback: '', suggestion: '' }])
    setWbInput('')
  }
  const delWbStep = (id: string) => setWbSteps(prev => prev.filter(s => s.id !== id))
  /** 单步骤校验：调用 whiteboard-validate，后端返回 {is_correct, feedback, suggestion} */
  const checkStep = async (idx: number) => {
    const steps = wbSteps
    if (!steps[idx] || !steps[idx].text.trim()) { message.info('步骤内容为空'); return }
    setWbChecking(true)
    try {
      const res = await client.post(API.tutor.agent.whiteboardValidate, { session_id: `wb-${Date.now()}`, step_index: idx, step_content: steps[idx].text, expected_answer: '' })
      const d = res.data?.data || {}
      setWbSteps(prev => prev.map((s, i) => i === idx ? { ...s, isCorrect: !!d.is_correct, feedback: d.feedback || '', suggestion: d.suggestion || '' } : s))
      if (d.is_correct) message.success(`步骤 ${idx + 1} 校验通过 ✅`)
      else message.warning(`步骤 ${idx + 1} 需要修改：${(d.feedback || '').slice(0, 30)}`)
    } catch {
      // 网络失败：本地兜底 —— 不崩，让用户重试
      message.error('校验请求失败，请检查网络')
    } finally { setWbChecking(false) }
  }
  /** 一键校验所有未校验的步骤 */
  const checkAllSteps = async () => {
    for (let i = 0; i < wbSteps.length; i++) {
      if (wbSteps[i].isCorrect === null) await checkStep(i)
    }
  }

  // —— 上传面板：图片 OCR / 文件文本注入 ——
  const handleImgUpload = async (file: File) => {
    const reader = new FileReader()
    reader.onload = async () => {
      const base64 = String(reader.result || '').replace(/^data:image\/\w+;base64,/, '')
      push({ id: `uimg-${Date.now()}`, role: 'user', content: `📤 上传图片：${file.name}（${(file.size / 1024).toFixed(1)} KB）`, created_at: Date.now() })
      setLoading(true)
      try {
        const res = await client.post(API.tutor.ocr, { image_base64: base64 })
        const d = res.data?.data || {}
        const q = d.question_text || ''
        // success 在响应顶层（res.data.success），data 内只有识别结果字段
        if (res.data?.success && q) {
          // 图片答疑链路：识别到的题目内容作为问题主体，自动走知识点讲解/解题链路（不讲解"图片识别"本身）
          push({ id: `aimg-${Date.now()}`, role: 'assistant', content: `已识别题目内容：\n\n> ${q}\n\n${d.options?.length ? '选项：' + d.options.map((o: any) => typeof o === 'string' ? o : o.text || o.content || '').join(' / ') : ''}\n\n正在针对题目内容为你解答…（类型：${d.subject || d.question_type || '未知'}）`, created_at: Date.now(), topic: topicRef.current })
          setTopicRef(d.subject || topicRef.current)
          // 图片答疑技能模式：强制走 image 链路；普通模式：按自然语言意图路由
          await askAgent(q, activeSkill === 'image' ? 'image' : undefined)
          fetchMastery()
        } else {
          push({ id: `aimg-${Date.now()}`, role: 'assistant', content: `图片识别失败（${res.data?.message || '未知错误'}）。请换一张清晰的图片，或直接用文字描述题目。`, created_at: Date.now() })
        }
      } catch {
        push({ id: `aimg-${Date.now()}`, role: 'assistant', content: '图片上传失败，请检查网络', created_at: Date.now() })
      } finally {
        setLoading(false)
      }
    }
    reader.readAsDataURL(file)
    setUploadPanelOpen(false)
  }
  const handleFileUpload = async (file: File) => {
    const TEXT_EXT = ['txt', 'md', 'py', 'js', 'ts', 'tsx', 'jsx', 'java', 'c', 'cpp', 'h', 'hpp', 'sql', 'json', 'yaml', 'yml', 'xml', 'css', 'html', 'log', 'go', 'rs', 'bash', 'sh', 'css']
    const ext = (file.name.split('.').pop() || '').toLowerCase()
    const isText = TEXT_EXT.includes(ext)
    const isSmall = file.size <= 200 * 1024
    if (isText && isSmall) {
      const text = await file.text()
      fileContextRef.current = `[附件：${file.name}]\n${text}`
      setPendingFile({ name: file.name, size: file.size })
      message.success(`已读入 ${file.name}，提问时会自动附带文件内容`)
    } else {
      // 二进制 / 大文件：只注入文件名 + 前 N 字节预览（纯文本兜底）
      fileContextRef.current = `[附件：${file.name}（${(file.size / 1024).toFixed(1)} KB，未展开内容）]`
      setPendingFile({ name: file.name, size: file.size })
      message.info(`${file.name} 已附带进上下文（${isText ? '文件过大，仅记录文件名' : '非文本文件，仅记录文件名'}）`)
    }
    setUploadPanelOpen(false)
  }
  /** Ctrl+V 粘贴图片 —— 自动走 handleImgUpload */
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const it of Array.from(items)) {
      if (it.type.startsWith('image/')) {
        e.preventDefault()
        const f = it.getAsFile()
        if (f) handleImgUpload(f)
        return
      }
    }
  }
  // 给 setTopicRef 一个包装（避免 linter 报未定义 —— 实际 fetchErrors 里用的是 topicRef.current 写法；这里仅用于 OCR 结果回填）
  const setTopicRef = (t: string) => { topicRef.current = t }

  /** 切换会话：回填该会话消息并设为当前会话（不丢失当前对话），收起侧边栏 */
  const loadSession = (s: Session) => {
    setCurrentSession(s.id)
    setMessages(s.messages.map(m => ({ ...m })))
    setSidebarOpen(false)
    setKgGraph(null); setKgFailed(false); setMindmap(null); setMindmapFailed(false); setStageIdx(0)
    setRecos([])
    sessionStartRef.current = Date.now() // 切换会话后重新计时
  }

  // —— 消息操作矩阵：AI 点赞/点踩（切换投票态 + 点击反馈） ——
  const handleVote = (id: string, type: 'like' | 'dislike') => {
    const cur = feedbackMap[id]
    const next = cur === type ? null : type
    setFeedbackMap(p => { const n = { ...p }; if (next) n[id] = next; else delete n[id]; return n })
    if (next === 'like') message.success('感谢你的认可 👍')
    else if (next === 'dislike') message.success('已收到反馈，我们会持续优化')
    else message.info('已取消反馈')
  }
  // 问题反馈：弹窗填写 → 提交感谢
  const openFeedback = (id: string) => { setFeedbackText(''); setFeedbackModal({ open: true, msgId: id }) }
  const submitFeedback = () => {
    if (!feedbackText.trim()) { message.info('请填写反馈内容'); return }
    setFeedbackModal({ open: false, msgId: '' })
    message.success('感谢你的反馈，我们会持续改进！')
  }
  // 用户消息：复制内容 / 重新编辑（回填输入框）
  const copyMsg = (m: Msg) => {
    navigator.clipboard?.writeText(m.content).then(() => message.success('已复制到剪贴板')).catch(() => message.error('复制失败'))
  }
  const reEdit = (m: Msg) => { setInput(m.content); textareaRef.current?.focus(); message.info('已回填到输入框，可修改后重新发送') }
  // 失败重试：移除失败气泡后同参重发（对齐挑战杯 handleRetry）
  const handleRetry = (m: Msg) => {
    const r = m.retry
    if (!r) return
    setMessages(prev => prev.filter(x => x.id !== m.id))
    if (r.type === 'agent') askAgent(r.question, r.skillType)
    else if (r.type === 'video') generateVideo(r.question)
  }

  const autoResize = () => { const t = textareaRef.current; if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 164) + 'px' }
  useEffect(() => { autoResize() }, [input])
  const onKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }

  // 点击5节点进度条 → 滚动定位到对应阶段消息并高亮
  const scrollToStage = (stage: StageKey) => {
    const idx = STAGES.indexOf(stage)
    if (idx < 0) return
    setStageIdx(idx)
    const target = messages.find(m => m.role === 'assistant' && m.stage === stage)
    if (target) {
      const el = document.getElementById(`msg-${target.id}`)
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.transition = 'background 0.3s'; el.style.background = `${C.primary}10`; setTimeout(() => { el.style.background = '' }, 1500) }
    }
  }

  const agentBadge = (agent?: string, stage?: StageKey) => {
    if (!agent) return null
    // 根据 agent 和 stage 显示调度组合
    const map: Record<string, string> = { 'knowledge': stage === '讲解' ? '讲解 Agent + 知识图谱 Agent' : stage === '练习' ? '批改 Agent + 学情 Agent' : stage === '总结' ? '学情 Agent' : '知识点辅导 Agent', 'code': '代码练习 Agent', 'multimodal': '多模态生成 Agent', 'analysis': '学情分析 Agent' }
    const label = map[agent] || agent
    return <span style={{ alignSelf: 'flex-start', fontSize: 11, color: C.primary, background: `${C.primary}1a`, borderRadius: 8, padding: '2px 8px', marginBottom: 4 }}>⚙️ 正在调度 {label}</span>
  }
  const btnBase: React.CSSProperties = { borderRadius: 12, border: `1px solid ${C.border}`, background: '#fff', padding: '4px 10px', fontSize: 12, color: '#5a7a72', cursor: 'pointer' }
  // 消息操作按钮样式（点赞/点踩/反馈/复制/重编辑）：激活态高亮 + 点击缩放反馈
  const voteStyle = (active: boolean): React.CSSProperties => ({ borderRadius: 10, border: `1px solid ${active ? C.primary : C.border}`, background: active ? `${C.primary}14` : '#fff', padding: '3px 10px', fontSize: 12, color: active ? C.primary : '#8a9a94', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, transition: 'all .15s' })
  // 主请求加载文案：按当前激活技能区分（示意图/知识图谱/解题/图片/通用）
  const loadingLabel = activeSkill === 'diagram' ? '示意图生成中…' : activeSkill === 'kg' ? '知识图谱生成中…' : activeSkill === 'whiteboard' ? '解题方案生成中…' : activeSkill === 'image' ? '题目解答生成中…' : 'AI 正在生成中…'
  const stageBadge = (s?: StageKey) => s ? <span style={{ fontSize: 11, color: C.primary, background: `${C.primary}1a`, borderRadius: 8, padding: '2px 8px' }}>{s}</span> : null
  // 知识图谱节点掌握状态配色：mastered=绿 / learning=蓝 / unlearned=灰
  const masteryStyle = (name: string): React.CSSProperties => {
    const s = masteryMap[name]
    if (s === 'mastered') return { background: '#e8f5e9', color: '#2e7d32', border: `1px solid #a5d6a7` }
    if (s === 'learning') return { background: '#e3f2fd', color: '#1565c0', border: `1px solid #90caf9` }
    return { background: '#f5f5f5', color: '#9db8b0', border: `1px solid ${C.border}` }
  }
  // 普通文本行渲染（标题/列表/段落）
  /** 行内解析：**加粗**（核心定义/关键结论 → 主题色高亮）+ `行内代码` + 知识点术语（浅色主题底，清晰不突兀） */
  const renderInline = (text: string, topic?: string): React.ReactNode[] => {
    const out: React.ReactNode[] = []
    const boldParts = text.split(/\*\*(.+?)\*\*/g)
    boldParts.forEach((p, i) => {
      if (i % 2 === 1) {
        out.push(<strong key={`b${i}`} style={{ fontWeight: 700, color: C.primary }}>{p}</strong>)
      } else if (p) {
        const codeParts = p.split(/`([^`]+)`/g)
        codeParts.forEach((cp, ci) => {
          if (ci % 2 === 1) {
            out.push(<code key={`c${i}-${ci}`} style={{ background: '#edf2ee', color: C.ink, padding: '1px 5px', borderRadius: 4, fontSize: 12, fontFamily: 'Consolas, Monaco, monospace' }}>{cp}</code>)
          } else if (cp) {
            // 知识点术语高亮：仅短术语（2-8 字）避免大面积着色
            if (topic && topic.length >= 2 && topic.length <= 8 && cp.includes(topic)) {
              const segs = cp.split(topic)
              segs.forEach((sg, si) => {
                if (sg) out.push(<span key={`s${i}-${ci}-${si}`}>{sg}</span>)
                if (si < segs.length - 1) out.push(<span key={`t${i}-${ci}-${si}`} style={{ background: `${C.primary}22`, color: C.ink, padding: '0 3px', borderRadius: 3, fontWeight: 600 }}>{topic}</span>)
              })
            } else {
              out.push(<span key={`p${i}-${ci}`}>{cp}</span>)
            }
          }
        })
      }
    })
    return out
  }

  const renderTextLines = (lines: string[], topic?: string) => {
    const out: React.ReactNode[] = []
    lines.forEach((line, i) => {
      if (/^#{1,4}\s/.test(line)) {
        const isH4 = /^####\s/.test(line)
        out.push(<div key={i} style={{ fontSize: isH4 ? 14 : 15, fontWeight: 700, color: C.primary, margin: '10px 0 4px' }}>{line.replace(/^#+\s/, '')}</div>); return
      }
      if (/^[-*]\s/.test(line)) { out.push(<div key={i} style={{ fontSize: 13, color: '#4a6a62', paddingLeft: 12, lineHeight: 1.8 }}>· {renderInline(line.replace(/^[-*]\s/, ''), topic)}</div>); return }
      if (/^\d+\.\s/.test(line)) { out.push(<div key={i} style={{ fontSize: 13, color: '#4a6a62', paddingLeft: 12, lineHeight: 1.8 }}>{renderInline(line, topic)}</div>); return }
      if (line.trim() === '') { out.push(<div key={i} style={{ height: 6 }} />); return }
      out.push(<div key={i} style={{ fontSize: 13, color: C.ink, lineHeight: 1.8, margin: '2px 0' }}>{renderInline(line, topic)}</div>)
    })
    return out
  }

  const renderContent = (text: string, role: string, stage?: StageKey, topic?: string) => {
    if (role === 'user') return text
    // 按 ``` 围栏切分：mermaid → 真实 SVG 渲染；其他代码 → CodeBlock（行号+高亮+复制/运行）；文本 → 行式渲染
    const segs: React.ReactNode[] = []
    const parts = text.split('```')
    parts.forEach((part, pi) => {
      if (pi % 2 === 1) {
        const nl = part.indexOf('\n')
        const lang = nl >= 0 ? part.slice(0, nl).trim() : ''
        const code = (nl >= 0 ? part.slice(nl + 1) : part).replace(/\n$/, '')
        if (lang === 'mermaid') segs.push(<MermaidDiagram key={`mm${pi}`} code={code} />)
        else segs.push(<CodeBlock key={`cb${pi}`} code={code} lang={lang} showRun={stage === '练习'} />)
      } else if (part.trim()) {
        segs.push(<React.Fragment key={`t${pi}`}>{renderTextLines(part.split('\n'), topic)}</React.Fragment>)
      }
    })
    return segs
  }

  const filteredErrors = errorFilter ? errors.filter(e => e.topic === errorFilter) : errors
  const errorTopics = Array.from(new Set(errors.map(e => e.topic))) // 筛选下拉选项
  // 会话标题模糊搜索（不区分大小写）
  const filteredSessions = sessionSearch.trim()
    ? sessions.filter(s => s.title.toLowerCase().includes(sessionSearch.trim().toLowerCase()))
    : sessions
  // 实时学情派生数据：已覆盖知识点（去重）+ 预估掌握度（阶段进度 45% 权重 + 覆盖知识点画像掌握度 55% 权重）
  const coveredKps = Array.from(new Set(messages.filter(m => m.role === 'assistant' && m.topic).map(m => m.topic!)))
  const estMastery = Math.min(95, Math.round(
    (stageIdx / (STAGES.length - 1)) * 45 +
    (coveredKps.length ? coveredKps.reduce((s, k) => s + (masteryMap[k] === 'mastered' ? 100 : masteryMap[k] === 'learning' ? 60 : 35), 0) / coveredKps.length * 0.55 : 0),
  ))

  return (
    <div className="tutor-root" style={{ display: 'flex', flexDirection: 'row', height: 'calc(100vh - 120px)', background: C.surface, borderRadius: 12, overflow: 'hidden', position: 'relative' }}>
      <style>{`@keyframes dot-bounce { 0%,80%,100% { transform: scale(0.6); opacity: 0.4 } 40% { transform: scale(1); opacity: 1 } }
        /* 动效①：消息气泡入场淡入上浮 */
        @keyframes msg-in { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: translateY(0) } }
        .msg-in { animation: msg-in .3s ease both; }
        .session-item:hover .session-del, .session-item:hover .session-exp { opacity: 1 !important; }
        .session-del:hover { color: #d46b5a !important; }
        .session-exp:hover { color: #5a9e8e !important; }
        .msg-act:active { transform: scale(0.94); }
        .msg-col:hover .msg-del { opacity: 1 !important; }
        .msg-del:hover { color: #d46b5a !important; border-color: #d46b5a !important; }
        /* 动效③：按钮点击缩放反馈（覆盖页面内所有原生按钮与 antd 按钮） */
        .tutor-root button:active:not(:disabled) { transform: scale(0.96); }
        .tutor-root button { transition: transform .12s ease, opacity .15s, background .15s, border-color .15s, color .15s; }
        /* 流式输出光标闪烁 */
        @keyframes tutorCursorBlink { 0%, 49% { opacity: 1 } 50%, 100% { opacity: 0 } }`}</style>
      {/* 左侧可折叠会话历史侧边栏（宽度平滑过渡动画；顶部新建会话 + 时间倒序列表 + 点击切换 + hover 导出/删除） */}
      <aside style={{ width: sidebarOpen ? 240 : 0, flexShrink: 0, background: '#fff', borderRight: sidebarOpen ? `1px solid ${C.border}` : 'none', overflow: 'hidden', transition: 'width .25s ease, border-color .25s ease' }}>
        <div style={{ width: 240, height: '100%', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: 12, borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: C.ink, marginBottom: 10, padding: '0 2px' }}><HistoryOutlined style={{ color: C.primary }} /> 历史会话</div>
            <button onClick={newSession} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, border: 'none', background: C.primary, color: '#fff', padding: '8px 0', fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'opacity .15s' }}><PlusOutlined /> 新建会话</button>
            {/* 会话标题模糊搜索框 */}
            <div style={{ position: 'relative', marginTop: 8 }}>
              <SearchOutlined style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#b0b8b4', fontSize: 12 }} />
              <input value={sessionSearch} onChange={e => setSessionSearch(e.target.value)} placeholder="搜索会话标题…" style={{ width: '100%', boxSizing: 'border-box', borderRadius: 10, border: `1px solid ${C.border}`, background: C.surface, padding: '6px 10px 6px 28px', fontSize: 12, color: C.ink, outline: 'none' }} />
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
            {sessions.length === 0 && <div style={{ fontSize: 12, color: '#9db8b0', textAlign: 'center', padding: '20px 0' }}>暂无历史会话</div>}
            {sessions.length > 0 && filteredSessions.length === 0 && <div style={{ fontSize: 12, color: '#9db8b0', textAlign: 'center', padding: '20px 0' }}>未找到匹配「{sessionSearch}」的会话</div>}
            {filteredSessions.map(s => {
              const active = s.id === currentSessionId
              return (
                <div key={s.id} onClick={() => loadSession(s)} className="session-item" style={{ position: 'relative', padding: '8px 10px', borderRadius: 10, cursor: 'pointer', marginBottom: 6, background: active ? `${C.primary}14` : C.surface, border: `1px solid ${active ? `${C.primary}66` : C.border}`, borderLeft: `3px solid ${active ? C.primary : 'transparent'}`, transition: 'all .15s' }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 18, fontSize: 12, color: C.ink, fontWeight: active ? 600 : 400 }}>{s.title}</div>
                  <div style={{ color: '#9db8b0', fontSize: 10, marginTop: 2 }}>{relTime(s.created)} · {s.messages.length} 条</div>
                  <button onClick={e => { e.stopPropagation(); exportSession(s) }} title="导出会话为 Markdown" className="session-exp" style={{ position: 'absolute', top: 8, right: 28, border: 'none', background: 'none', color: '#b0b8b4', cursor: 'pointer', fontSize: 12, opacity: 0, transition: 'opacity .15s, color .15s' }}><FileTextOutlined /></button>
                  <button onClick={e => { e.stopPropagation(); deleteSession(s.id) }} title="删除会话" className="session-del" style={{ position: 'absolute', top: 8, right: 8, border: 'none', background: 'none', color: '#b0b8b4', cursor: 'pointer', fontSize: 12, opacity: 0, transition: 'opacity .15s, color .15s' }}><DeleteOutlined /></button>
                </div>
              )
            })}
          </div>
          {/* 底部：清空所有会话入口（二次确认） */}
          <div style={{ padding: 8, borderTop: `1px solid ${C.border}` }}>
            <button onClick={clearAllSessions} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, border: '1px solid #ffd6d6', background: '#fff5f5', color: '#d46b5a', padding: '7px 0', fontSize: 12, cursor: 'pointer', transition: 'all .15s' }}><DeleteOutlined /> 清空所有会话</button>
          </div>
        </div>
      </aside>
      {/* 右侧主区域（header + main + footer 纵向排列） */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 8, padding: '12px 16px', background: 'rgba(255,255,255,0.92)', borderBottom: `1px solid ${C.border}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Button type="text" icon={<MenuOutlined />} onClick={() => setSidebarOpen(v => !v)} style={{ color: C.ink }} title={sidebarOpen ? '收起会话列表' : '展开会话列表'} />
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg,#5a9e8e,#7ECFBF)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><RobotOutlined style={{ color: '#fff', fontSize: 20 }} /></div>
          <h1 style={{ fontSize: 18, fontWeight: 700, color: C.ink, margin: 0, lineHeight: 1.2 }}>智能辅导</h1>
        </div>
        <div style={{ display: 'flex', gap: 0, borderRadius: 8, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          {answerModes.map(m => (
            <button key={m.key} onClick={() => onModeChange(m.key)} style={{ border: 'none', padding: '6px 12px', fontSize: 13, cursor: 'pointer', background: answerMode === m.key ? C.primary : '#fff', color: answerMode === m.key ? '#fff' : '#666', transition: 'all .2s' }}>{m.label}</button>
          ))}
        </div>
      </header>
      <main ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: '20px 16px', background: '#fff' }}>
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 18, padding: '10px 14px', background: C.surface, borderRadius: 12 }}>
            {STAGES.map((s, i) => (
              <React.Fragment key={s}>
                <div onClick={() => scrollToStage(s)} style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, cursor: 'pointer', opacity: i <= stageIdx ? 1 : 0.45 }}>
                  <div style={{ width: 22, height: 22, borderRadius: '50%', background: i < stageIdx ? C.primary : '#fff', border: `2px solid ${i === stageIdx ? C.primary : C.border}`, color: i <= stageIdx ? '#fff' : '#9db8b0', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>{i < stageIdx ? '✓' : i + 1}</div>
                  <span style={{ fontSize: 12, color: i === stageIdx ? C.primary : '#7a8a84', fontWeight: i === stageIdx ? 600 : 400 }}>{s}</span></div>
                {i < STAGES.length - 1 && <div style={{ flex: 1, height: 2, background: i < stageIdx ? C.primary : C.border, borderRadius: 2 }} />}
              </React.Fragment>
            ))}
          </div>
          {messages.length === 0 && !loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '42vh', gap: 24 }}>
              <div style={{ width: 64, height: 64, borderRadius: 18, background: 'linear-gradient(135deg,#5a9e8e,#7ECFBF)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(90,158,142,0.25)' }}><RobotOutlined style={{ color: '#fff', fontSize: 30 }} /></div>
              <h2 style={{ fontSize: 24, fontWeight: 700, color: C.ink, textAlign: 'center', margin: 0 }}>你好，我是你的 AI 辅导助手</h2>
              <p style={{ marginTop: 4, fontSize: 14, color: '#7A9A92', textAlign: 'center', maxWidth: 420 }}>我可以陪你讲解知识点、练习题目、生成示意图和梳理知识路径</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, width: '100%', maxWidth: 480 }}>
                {presetQuestions.map(q => (
                  <button key={q.label} onClick={() => send(q.query)} style={{ borderRadius: 24, border: `${C.primary}26`, background: '#fff', padding: '10px 16px', fontSize: 14, color: C.ink, cursor: 'pointer', textAlign: 'left', boxShadow: '0 2px 8px rgba(90,158,142,0.08)' }}>{q.label}</button>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 480 }}>
                {capabilityTags.map(t => (
                  <span key={t} style={{ borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface, padding: '4px 12px', fontSize: 12, color: '#5a7a72' }}>{t}</span>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 16 }}>
              {messages.map(m => m.role === 'system' ? (
                <div key={m.id} className="msg-in" style={{ alignSelf: 'center', background: `${C.primary}14`, color: '#4a7a70', fontSize: 12, borderRadius: 10, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  {m.errorBook ? <BookOutlined style={{ color: C.primary }} /> : <BulbOutlined style={{ color: C.primary }} />}{m.content}
                  {m.review && <span style={{ display: 'flex', gap: 6 }}>
                    <Button size="small" type="primary" onClick={generateReview} style={{ borderRadius: 10, fontSize: 12, height: 24 }}>生成复习讲义</Button>
                    {reviewMd && <Button size="small" onClick={() => exportReviewPdf(reviewMd, `复习讲义_${Date.now()}`)} style={{ ...btnBase, height: 24 }}>导出PDF</Button>}
                  </span>}
                </div>
              ) : (
                <div key={m.id} id={`msg-${m.id}`} className="msg-in" style={{ display: 'flex', direction: m.role === 'user' ? 'rtl' : 'ltr', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: m.role === 'user' ? C.primary : '#fff', border: m.role === 'assistant' ? `1px solid ${C.border}` : 'none', color: m.role === 'user' ? '#fff' : C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 600, flexShrink: 0 }}>{m.role === 'user' ? '我' : 'AI'}</div>
                  <div className="msg-col" style={{ maxWidth: '72%', display: 'flex', flexDirection: 'column', position: 'relative' }}>
                    {/* 单条消息删除：hover 浮出（AI 消息在气泡右侧、用户消息在左侧，避免溢出），点击二次确认 */}
                    <button onClick={() => deleteMessage(m)} title="删除这条消息" className="msg-del" style={{ position: 'absolute', top: 2, width: 24, height: 24, borderRadius: '50%', border: `1px solid ${C.border}`, background: '#fff', color: '#b0b8b4', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0, transition: 'opacity .15s, color .15s, border-color .15s', zIndex: 6, ...(m.role === 'user' ? { right: '100%', marginRight: 6 } : { left: '100%', marginLeft: 6 }) }}><DeleteOutlined /></button>
                    {agentBadge(m.agent, m.stage)}
                    {/* 解题白板技能：结构化分步解题卡片（气泡内渲染 + 逐步骤 AI 校验） */}
                    {m.wbSolution && <WbSolutionCard solution={m.wbSolution} />}
                    {/* 知识图谱可视化卡片（SVG 前置链实线箭头 + 关联虚线曲线 + 掌握状态配色；讲解阶段或知识图谱技能触发） */}
                    {(m.stage === '讲解' || m.kgCard) && (kgGraph ? (
                      <KnowledgeGraphCard primary={kgGraph.primary} primaryDescription={kgGraph.primaryDescription} prerequisites={kgGraph.prerequisites} related={kgGraph.related} mastery={masteryMap} onExplain={name => send(name)} />
                    ) : kgFailed ? (
                      <SkillErrorCard text="知识图谱生成失败，请稍后再试" onRetry={() => { setKgFailed(false); setKgGraph(null); fetchKg(topicRef.current || '') }} />
                    ) : kgLoading ? (
                      <SkillLoadingCard text="知识图谱生成中…" />
                    ) : null)}
                    {/* 思维导图 —— 生成中 spinner / 失败友好提示+重试 / 成功真实 SVG 渲染 */}
                    {m.stage === '讲解' && (mindmap ? <MermaidDiagram code={mindmap} /> : mindmapLoading ? <SkillLoadingCard text="思维导图生成中…" /> : mindmapFailed ? <SkillErrorCard text="思维导图生成失败，请稍后再试" onRetry={() => { setMindmapFailed(false); setMindmap(null); fetchMindmap(topicRef.current || m.topic || '') }} /> : null)}
                    {/* 练习节点：白板按钮（被动唤起） */}
                    {m.stage === '练习' && (
                      <button onClick={startWhiteboard} style={{ ...btnBase, borderColor: C.primary, color: C.primary, display: 'flex', alignItems: 'center', gap: 4, marginBottom: 6 }}><EditOutlined /> 打开解题白板</button>
                    )}
                    {/* 视频教学卡片：场景列表 + 画面 + 旁白 + 要点 */}
                    {m.videoScript && (() => {
                      const vs = m.videoScript!
                      return (
                        <div style={{ marginBottom: 6, borderRadius: 12, border: `1px solid ${C.primary}40`, background: `linear-gradient(90deg,${C.primary}12 0%,#fff 100%)`, padding: '10px 14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontSize: 13, fontWeight: 600, color: C.ink }}>
                            <VideoCameraOutlined style={{ color: C.primary }} />
                            <span>{vs.title}</span>
                            <span style={{ fontSize: 11, color: '#9db8b0', fontWeight: 400 }}>· 约 {vs.duration_seconds}s</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {vs.scenes?.map(s => (
                              <div key={s.index} style={{ borderRadius: 10, border: `1px solid ${C.border}`, background: '#fff', padding: '8px 10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                  <span style={{ fontSize: 12, fontWeight: 600, color: C.primary }}>场景 {s.index}</span>
                                  <span style={{ fontSize: 11, color: '#9db8b0' }}>{s.duration}s</span>
                                </div>
                                <div style={{ fontSize: 11, color: '#4a6a62', marginBottom: 3, lineHeight: 1.6 }}>🎬 <b>画面：</b>{s.visual}</div>
                                <div style={{ fontSize: 12, color: C.ink, lineHeight: 1.7, background: `${C.primary}10`, borderRadius: 6, padding: '4px 8px' }}>🎙️ {s.narration}</div>
                                {s.key_points?.length > 0 && (
                                  <div style={{ marginTop: 4, fontSize: 11, color: '#5a7a72' }}>
                                    🔑 {s.key_points.join(' / ')}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })()}
                    <div style={{ padding: '12px 16px', borderRadius: 16, background: m.role === 'user' ? C.primary : (m.error ? '#fff5f5' : '#fff'), color: m.role === 'user' ? '#fff' : (m.error ? '#8b3a2f' : C.ink), border: m.role === 'assistant' ? `1px solid ${m.error ? '#ffd6d6' : C.border}` : 'none', lineHeight: 1.7, boxShadow: m.role === 'assistant' ? '0 2px 8px rgba(0,0,0,0.04)' : 'none', borderTopLeftRadius: m.role === 'user' ? 4 : 16, borderTopRightRadius: m.role === 'user' ? 16 : 4 }}>{renderContent(m.content, m.role, m.stage, m.topic)}{m.streaming && <span style={{ display: 'inline-block', width: 7, height: 14, marginLeft: 2, verticalAlign: 'text-bottom', background: C.primary, borderRadius: 2, animation: 'tutorCursorBlink 0.9s steps(2) infinite' }}></span>}</div>
                    <span style={{ fontSize: 10, color: '#9db8b0', marginTop: 4, textAlign: m.role === 'user' ? 'right' : 'left' }}>{new Date(m.created_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
                    {m.role === 'assistant' && stageBadge(m.stage)}
                    {m.role === 'assistant' && m.actions && (
                      <>
                        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          {quickActions.map(a => <button key={a.label} onClick={() => followUp(a.label)} style={{ ...btnBase, display: 'flex', alignItems: 'center', gap: 4, borderColor: a.label === '收录错题本' && errors.some(e => e.topic === m.topic) ? C.primary : C.border, color: a.label === '收录错题本' && errors.some(e => e.topic === m.topic) ? C.primary : '#5a7a72', background: a.label === '收录错题本' && errors.some(e => e.topic === m.topic) ? `${C.primary}10` : '#fff' }}>{a.icon} {a.label}</button>)}
                          {answerMode === 'guide' && (
                            <button onClick={() => startGuide(m.topic || m.content.slice(0, 40))} style={{ ...btnBase, borderColor: C.primary, color: C.primary, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}><ThunderboltOutlined />开始苏格拉底引导</button>
                          )}
                        </div>
                        {/* 消息操作矩阵：点赞 / 点踩 / 问题反馈（点击有状态高亮 + toast 反馈） */}
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
                          <button onClick={() => handleVote(m.id, 'like')} className="msg-act" style={voteStyle(feedbackMap[m.id] === 'like')}>{feedbackMap[m.id] === 'like' ? <LikeFilled /> : <LikeOutlined />} 赞</button>
                          <button onClick={() => handleVote(m.id, 'dislike')} className="msg-act" style={voteStyle(feedbackMap[m.id] === 'dislike')}>{feedbackMap[m.id] === 'dislike' ? <DislikeFilled /> : <DislikeOutlined />} 踩</button>
                          <button onClick={() => openFeedback(m.id)} className="msg-act" style={voteStyle(false)}><MessageOutlined /> 反馈</button>
                        </div>
                      </>
                    )}
                    {/* 失败兜底：重试入口（移除失败气泡后同参重发） */}
                    {m.retry && (
                      <button onClick={() => handleRetry(m)} className="msg-act" style={{ marginTop: 8, borderRadius: 10, border: `1px solid ${C.primary}66`, background: C.surface, padding: '4px 12px', fontSize: 12, color: C.primary, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}><ReloadOutlined /> 重试</button>
                    )}
                    {/* 用户消息操作：复制内容 / 重新编辑（回填输入框） */}
                    {m.role === 'user' && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
                        <button onClick={() => copyMsg(m)} className="msg-act" style={voteStyle(false)}><CopyOutlined /> 复制</button>
                        <button onClick={() => reEdit(m)} className="msg-act" style={voteStyle(false)}><EditOutlined /> 重新编辑</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div style={{ display: 'flex', direction: 'ltr', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#fff', border: `1px solid ${C.border}`, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 600 }}>AI</div>
                  {/* 技能加载态：spinner + 「正在生成中」文案（按当前技能区分），避免空白等待 */}
                  <div style={{ padding: '12px 16px', borderRadius: 16, background: '#fff', border: `1px solid ${C.border}`, borderTopLeftRadius: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <LoadingOutlined style={{ color: C.primary, fontSize: 14 }} />
                    <span style={{ fontSize: 12, color: '#7a8a84' }}>{loadingLabel}</span>
                  </div>
                </div>
              )}
              {/* 后继学习推荐：总结节点后自动出现，点击跳转讲解并同步学习路径进度 */}
              {recos.length > 0 && (
                <div className="msg-in" style={{ alignSelf: 'stretch', border: `1px dashed ${C.primary}66`, background: `${C.primary}0d`, borderRadius: 14, padding: '10px 14px' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: C.ink, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AimOutlined style={{ color: C.primary }} /> 后继学习推荐 · 点击跳转讲解
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {recos.map(r => (
                      <button key={r} onClick={() => jumpReco(r)} style={{ borderRadius: 18, border: `1px solid ${C.primary}66`, background: '#fff', color: C.primary, padding: '5px 14px', fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, transition: 'all .15s' }}>
                        📚 {r} <span style={{ fontSize: 11 }}>→</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
      <footer style={{ position: 'sticky', bottom: 0, padding: '12px 16px', borderTop: `1px solid ${C.border}`, background: 'rgba(255,255,255,0.95)' }}>
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, justifyContent: 'center' }}>
            {footerSkills.map(s => {
              const active = activeSkill === s.action
              return (
                <button key={s.label} onClick={() => { if (s.action === 'errorbook') { fetchErrors(); setShowErrorBook(true) } else setActiveSkill(prev => (prev === s.action ? null : (s.action as SkillKey))) }} style={{ borderRadius: 20, border: active ? `1px solid ${C.primary}` : '1px solid transparent', background: active ? `${C.primary}14` : C.surface, padding: '4px 12px', fontSize: 12, color: active ? C.primary : '#5a7a72', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontWeight: active ? 600 : 400 }}>{s.icon} {s.label}</button>
              )
            })}
          </div>
          {/* 待发送附件芯片（可移除） */}
          {pendingFile && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, padding: '4px 10px', borderRadius: 10, background: `${C.primary}14`, fontSize: 12, color: C.primary, alignSelf: 'flex-start', width: 'fit-content' }}>
              <FileTextOutlined /> {pendingFile.name} <span style={{ color: '#9db8b0', fontSize: 10 }}>· {(pendingFile.size / 1024).toFixed(1)} KB</span>
              <button onClick={() => { setPendingFile(null); fileContextRef.current = '' }} style={{ border: 'none', background: 'none', color: '#d46b5a', cursor: 'pointer', fontSize: 12 }}>✕</button>
            </div>
          )}
          {/* 技能胶囊标签（豆包式技能交互：点击顶部技能按钮出现，× 关闭回到普通对话，同一时间只激活一个） */}
          {activeSkill && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 16, background: `${C.primary}14`, border: `1px solid ${C.primary}66`, color: C.ink, padding: '3px 6px 3px 12px', fontSize: 12, fontWeight: 600 }}>
                {SKILL_META[activeSkill].icon}
                {SKILL_META[activeSkill].label}
                <button onClick={() => setActiveSkill(null)} title="关闭技能" style={{ border: 'none', background: `${C.primary}22`, color: C.primary, width: 18, height: 18, borderRadius: '50%', cursor: 'pointer', fontSize: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>✕</button>
              </span>
              <span style={{ fontSize: 11, color: '#9db8b0' }}>技能模式已开启 · 结果将直接在对话中呈现</span>
            </div>
          )}
          <div style={{ position: 'relative' }}>
            <div style={{ borderRadius: 16, border: `1px solid ${C.border}`, background: '#fff', padding: '6px 8px 4px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                {/* 上传按钮（+ 号圆形） */}
                <div style={{ position: 'relative' }}>
                  <button onClick={() => setUploadPanelOpen(v => !v)} title="上传图片/文件" style={{ width: 40, height: 40, borderRadius: '50%', border: uploadPanelOpen ? `1px solid ${C.primary}` : 'none', background: uploadPanelOpen ? C.surface : C.surface, color: uploadPanelOpen ? C.primary : '#b0b8b4', cursor: 'pointer', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <PlusOutlined />
                  </button>
                </div>
                {/* 原白板按钮挪到右侧（避免 + 号和白板冲突） */}
                <button onClick={startWhiteboard} title="解题白板" style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', background: C.surface, color: '#b0b8b4', cursor: 'pointer', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <EditOutlined />
                </button>
                <textarea ref={textareaRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={onKeyDown} onPaste={handlePaste} placeholder={activeSkill ? SKILL_META[activeSkill].placeholder : '输入你的问题…（支持 Ctrl+V 粘贴图片）'} rows={1} style={{ flex: 1, resize: 'none', border: 'none', outline: 'none', background: 'transparent', padding: '10px 4px', fontSize: 15, lineHeight: 1.6, color: '#1a1a1a', maxHeight: 164, overflowY: 'auto' }} />
                {pendingRedoRef.current && (
                  <Button icon={<CheckCircleOutlined />} onClick={verifyRedo} loading={verifying} style={{ height: 40, borderRadius: 12, padding: '0 14px', flexShrink: 0, borderColor: '#2e7d32', color: '#2e7d32', background: '#fff' }}>验证答案</Button>
                )}
                <Button type="primary" icon={<SendOutlined />} onClick={() => send()} disabled={loading || !input.trim()} style={{ height: 40, borderRadius: 12, padding: '0 16px', flexShrink: 0 }}>发送</Button>
              </div>
              {/* 轻量快捷键提示条：紧贴输入框下沿，浅灰小字，不遮挡输入区域 */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 4, paddingRight: 6, fontSize: 10, color: '#bcc8c2', letterSpacing: 0.3 }}>
                <span>Enter 发送</span><span style={{ color: '#d8e0dc' }}>·</span><span>Ctrl+N 新建会话</span><span style={{ color: '#d8e0dc' }}>·</span><span>Ctrl+1/2/3 切换模式</span><span style={{ color: '#d8e0dc' }}>·</span><span>Ctrl+B 错题本</span>
              </div>
            </div>
            {/* 上传面板（+ 号按钮弹出的下拉面板） */}
            {uploadPanelOpen && (
              <>
                <div onClick={() => setUploadPanelOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 5 }} />
                <div style={{ position: 'absolute', bottom: 48, left: 0, width: 240, borderRadius: 12, border: `1px solid ${C.border}`, background: '#fff', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', zIndex: 10, padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button onClick={() => { imgInputRef.current?.click() }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, border: 'none', background: C.surface, color: C.ink, cursor: 'pointer', fontSize: 13, textAlign: 'left' }}>
                    <PictureOutlined style={{ color: C.primary, fontSize: 16 }} /> 上传图片（拍照/截图）
                  </button>
                  <button onClick={() => { fileInputRef.current?.click() }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, border: 'none', background: C.surface, color: C.ink, cursor: 'pointer', fontSize: 13, textAlign: 'left' }}>
                    <UploadOutlined style={{ color: C.primary, fontSize: 16 }} /> 上传文件（≤200KB 自动读入）
                  </button>
                  <div style={{ fontSize: 10, color: '#9db8b0', padding: '4px 6px' }}>也可直接 Ctrl+V 粘贴图片到输入框</div>
                </div>
              </>
            )}
          </div>
        </div>
        {/* 两个隐藏 file input */}
        <input ref={imgInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) handleImgUpload(f); e.target.value = '' }} />
        <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) handleFileUpload(f); e.target.value = '' }} />
      </footer>
      </div>
      {/* 实时学情悬浮卡（对话区右侧，可收起；学习时长/覆盖知识点/预估掌握度随对话进度实时更新） */}
      <LearningStatusCard open={statusOpen} onToggle={setStatusOpen} durationMs={now - sessionStartRef.current} coveredKps={coveredKps} estMastery={estMastery} stage={STAGES[stageIdx]} />
      {/* 我的错题本面板 */}
      <ErrorBookPanel open={showErrorBook} onClose={() => setShowErrorBook(false)} errors={errors} filteredErrors={filteredErrors} errorFilter={errorFilter} onFilterChange={setErrorFilter} errorTopics={errorTopics} onExport={exportErrorsMd} onExplain={explainError} onRedo={redoError} />
      {/* 问题反馈弹窗：对某条 AI 回答提交改进建议 */}
      <Modal title="问题反馈" open={feedbackModal.open} onCancel={() => setFeedbackModal({ open: false, msgId: '' })} footer={null} width={480} centered>
        <div style={{ fontSize: 12, color: '#5a7a72', marginBottom: 10 }}>你的反馈将帮助我们持续改进辅导质量，请描述这条回答的问题（如：讲解不准确、步骤不完整、答非所问等）。</div>
        <textarea value={feedbackText} onChange={e => setFeedbackText(e.target.value)} placeholder="写下你的反馈…" style={{ width: '100%', height: 100, borderRadius: 8, border: `1px solid ${C.border}`, padding: '8px 12px', fontSize: 13, resize: 'none', outline: 'none', color: C.ink }} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <Button onClick={() => setFeedbackModal({ open: false, msgId: '' })}>取消</Button>
          <Button type="primary" onClick={submitFeedback} disabled={!feedbackText.trim()} style={{ background: C.primary, borderColor: C.primary }}>提交反馈</Button>
        </div>
      </Modal>
      <Modal title="苏格拉底引导" open={guideModal.open} onCancel={() => setGuideModal(g => ({ ...g, open: false }))} footer={null} width={560} centered>
        <div style={{ background: C.surface, borderRadius: 10, padding: 8, marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#5a7a72', marginBottom: 6 }}><span>第 {guideModal.current + 1} / {guideModal.steps.length} 步 · 会话 {guideModal.sessionId.slice(0, 12)}</span><span style={{ color: guideModal.wrong >= 2 ? '#d46b5a' : C.primary }}>答错 {guideModal.wrong}/3</span></div>
          <div style={{ display: 'flex', gap: 4 }}>{guideModal.steps.map((_: any, i: number) => <div key={i} style={{ flex: 1, height: 5, borderRadius: 3, background: i < guideModal.current ? C.primary : i === guideModal.current ? `${C.primary}66` : C.border }} />)}</div>
        </div>
        <div style={{ background: C.surface, borderRadius: 12, padding: '12px 14px', fontSize: 14, color: C.ink, marginBottom: 12, border: `1px solid ${C.border}` }}>{(guideModal.steps[guideModal.current] as any)?.question || guideModal.steps[0]?.question || '请先思考一下…'}</div>
        <textarea value={guideInput} onChange={e => setGuideInput(e.target.value)} placeholder="写下你的思考…" style={{ width: '100%', height: 80, borderRadius: 8, border: `1px solid ${C.border}`, padding: '8px 12px', fontSize: 14, resize: 'none', outline: 'none', color: C.ink, marginBottom: 10 }} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><Button onClick={() => client.post(API.tutor.guide.abandon, { session_id: guideModal.sessionId }).catch(() => {}).then(() => setGuideModal(g => ({ ...g, open: false })))}>放弃引导</Button><Button type="primary" onClick={submitGuide} disabled={!guideInput.trim()}>提交回答</Button></div>
      </Modal>
      <Modal title="解题白板" open={wbOpen} onCancel={() => setWbOpen(false)} footer={null} width={820} centered>
        <div style={{ display: 'flex', gap: 12, minHeight: 380 }}>
          {/* 左：分步输入 + AI 校验（正确绿色高亮 / 错误红色高亮 + 提示） */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>解题步骤（{wbSteps.length} 步）</span>
              <Button size="small" onClick={checkAllSteps} loading={wbChecking} disabled={wbSteps.length === 0} style={{ borderRadius: 10, borderColor: C.primary, color: C.primary }}>
                <CheckCircleOutlined /> AI 校验全部步骤
              </Button>
            </div>
            {wbSteps.length === 0 && (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px dashed ${C.border}`, borderRadius: 10, color: '#9db8b0', fontSize: 12 }}>
                暂无步骤 —— 在下方输入解题步骤，按顺序添加后点击「AI 校验」
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
              {wbSteps.map((s, i) => {
                const borderColor = s.isCorrect === true ? '#66bb6a' : s.isCorrect === false ? '#d46b5a' : C.border
                const bg = s.isCorrect === true ? '#e8f5e9' : s.isCorrect === false ? '#fff5f5' : '#fff'
                return (
                  <div key={s.id} style={{ border: `1px solid ${borderColor}`, borderRadius: 10, background: bg, padding: '8px 10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ flex: 1, fontSize: 13, color: C.ink, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                        <span style={{ fontWeight: 600, color: C.primary }}>步骤 {i + 1}：</span>{s.text}
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        {s.isCorrect === null && <Button size="small" onClick={() => checkStep(i)} loading={wbChecking} style={{ borderRadius: 8, borderColor: C.primary, color: C.primary, fontSize: 11, height: 24 }}>AI 校验</Button>}
                        {s.isCorrect === true && <CheckCircleOutlined style={{ color: '#2e7d32', fontSize: 18 }} />}
                        {s.isCorrect === false && <CloseCircleOutlined style={{ color: '#d46b5a', fontSize: 18 }} />}
                        <button onClick={() => delWbStep(s.id)} style={{ border: 'none', background: 'none', color: '#b0b8b4', cursor: 'pointer', fontSize: 12 }}>✕</button>
                      </div>
                    </div>
                    {s.isCorrect === false && (s.feedback || s.suggestion) && (
                      <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 8, background: '#ffecec', fontSize: 11, lineHeight: 1.6, color: '#8b3a2f' }}>
                        {s.feedback && <div>💡 <b>问题：</b>{s.feedback}</div>}
                        {s.suggestion && <div style={{ marginTop: 2 }}>🔧 <b>建议：</b>{s.suggestion}</div>}
                      </div>
                    )}
                    {s.isCorrect === true && (
                      <div style={{ marginTop: 4, fontSize: 11, color: '#2e7d32' }}>✅ 步骤正确，可继续下一步</div>
                    )}
                  </div>
                )
              })}
            </div>
            {/* 新步骤输入 */}
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
              <textarea value={wbInput} onChange={e => setWbInput(e.target.value)} placeholder="输入解题步骤内容…" rows={2} style={{ flex: 1, borderRadius: 8, border: `1px solid ${C.border}`, padding: '6px 10px', fontSize: 13, resize: 'none', outline: 'none', color: C.ink }} />
              <Button type="primary" onClick={addWbStep} disabled={!wbInput.trim()} style={{ borderRadius: 10, height: 34 }}>添加步骤</Button>
            </div>
          </div>
          {/* 右：手绘白板（辅助草稿，可保留） */}
          <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, color: '#5a7a72', display: 'flex', justifyContent: 'space-between' }}>
              <span>✏️ 手绘草稿区</span>
              <button onClick={() => { const c = canvasRef.current; if (c) c.getContext('2d')!.clearRect(0, 0, c.width, c.height) }} style={{ border: 'none', background: 'none', color: C.primary, cursor: 'pointer', fontSize: 11 }}>清空</button>
            </div>
            <canvas ref={canvasRef} width={280} height={320} onPointerDown={wbDown} onPointerMove={wbMove} onPointerUp={wbUp} onPointerLeave={wbUp} style={{ width: 280, height: 320, borderRadius: 10, border: `1px solid ${C.border}`, background: '#fff', touchAction: 'none', cursor: 'crosshair' }} />
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default Tutoring