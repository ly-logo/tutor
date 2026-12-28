import React, { useMemo, useState } from 'react'
import { ApartmentOutlined } from '@ant-design/icons'

export type GraphMastery = 'mastered' | 'learning' | 'unlearned' | 'current'

interface GraphTopicNode {
  name: string
  difficulty?: number
  /** 知识点核心说明（悬浮预览展示） */
  description?: string
}

interface KnowledgeGraphCardProps {
  /** 当前知识点（路径终点，高亮显示） */
  primary: string
  /** 当前知识点核心说明（悬浮预览展示） */
  primaryDescription?: string
  /** 前置知识链（按学习顺序） */
  prerequisites: GraphTopicNode[]
  /** 关联知识点 */
  related: GraphTopicNode[]
  /** 掌握状态映射（mastered/learning/unlearned，来自画像掌握度） */
  mastery: Record<string, GraphMastery>
  /** 点击节点 → 自动发起该知识点讲解 */
  onExplain: (name: string) => void
}

// ============ 布局计算 ============

/** 估算文本渲染宽度（CJK 全角按字号，ASCII 按 0.62 倍） */
function estTextWidth(text: string, fontPx: number): number {
  let w = 0
  for (const ch of text) {
    w += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? fontPx : fontPx * 0.62
  }
  return w
}

interface LaidNode {
  name: string
  status: GraphMastery
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  description?: string
  difficulty?: number
}

// 掌握状态配色（与页面现有 masteryStyle 一致：绿=已掌握 / 蓝=学习中 / 灰=未学 / 深绿=当前）
const STATUS_STYLE: Record<GraphMastery, { fill: string; stroke: string; text: string }> = {
  mastered: { fill: '#e8f5e9', stroke: '#a5d6a7', text: '#2e7d32' },
  learning: { fill: '#e3f2fd', stroke: '#90caf9', text: '#1565c0' },
  unlearned: { fill: '#f7f8f7', stroke: '#d8e5e0', text: '#9db8b0' },
  current: { fill: '#5a9e8e', stroke: '#3A6B5E', text: '#ffffff' },
}

const LEGEND: Array<{ status: GraphMastery; label: string }> = [
  { status: 'mastered', label: '已掌握' },
  { status: 'learning', label: '学习中' },
  { status: 'unlearned', label: '未学' },
  { status: 'current', label: '当前' },
]

/** 名称过长时截断，完整名称放 title 提示 */
function truncate(name: string, maxChars: number): string {
  return name.length > maxChars ? name.slice(0, maxChars - 1) + '…' : name
}

// ============ 组件 ============

const KnowledgeGraphCard: React.FC<KnowledgeGraphCardProps> = ({ primary, primaryDescription, prerequisites, related, mastery, onExplain }) => {
  // 悬浮预览：当前悬停节点（null = 无预览）
  const [hoverNode, setHoverNode] = useState<LaidNode | null>(null)
  const { nodes, width, height, links } = useMemo(() => {
    const pad = 14
    const gap = 40 // 行内节点间距（容纳箭头）
    const relGap = 18

    const statusOf = (name: string, fallback: GraphMastery): GraphMastery => mastery[name] ?? fallback

    // 第一行：前置链 → 当前知识点
    const row1: LaidNode[] = []
    let x = pad
    const row1Y = 18
    for (const p of prerequisites) {
      const display = truncate(p.name, 10)
      const w = Math.max(estTextWidth(display, 12) + 26, 56)
      const h = 34
      row1.push({ name: p.name, status: statusOf(p.name, 'unlearned'), x, y: row1Y, w, h, cx: x + w / 2, cy: row1Y + h / 2, description: p.description, difficulty: p.difficulty })
      x += w + gap
    }
    // 当前知识点（终点，放大高亮）
    const primaryDisplay = truncate(primary, 12)
    const pw = Math.max(estTextWidth(primaryDisplay, 13) + 32, 72)
    const ph = 42
    const primaryNode: LaidNode = {
      name: primary,
      status: 'current',
      x,
      y: row1Y - 4,
      w: pw,
      h: ph,
      cx: x + pw / 2,
      cy: row1Y - 4 + ph / 2,
      description: primaryDescription,
    }
    row1.push(primaryNode)
    const row1Width = x + pw - pad + pad

    // 第二行：关联知识点（虚线连向当前知识点）
    const row2: LaidNode[] = []
    let rx = pad
    const row2Y = 104
    for (const r of related) {
      const display = truncate(r.name, 10)
      const w = Math.max(estTextWidth(display, 11) + 22, 52)
      const h = 30
      row2.push({ name: r.name, status: statusOf(r.name, 'unlearned'), x: rx, y: row2Y, w, h, cx: rx + w / 2, cy: row2Y + h / 2, description: r.description, difficulty: r.difficulty })
      rx += w + relGap
    }
    const row2Width = related.length > 0 ? rx - relGap - pad + pad : 0

    // 连线：前置链实线箭头 + 关联虚线
    const links: Array<{ from: LaidNode; to: LaidNode; dashed: boolean; path: string }> = []
    for (let i = 0; i < row1.length - 1; i++) {
      const a = row1[i]
      const b = row1[i + 1]
      links.push({ from: a, to: b, dashed: false, path: `M ${a.x + a.w} ${a.cy} L ${b.x - 6} ${b.cy}` })
    }
    for (const r of row2) {
      links.push({
        from: primaryNode,
        to: r,
        dashed: true,
        // 从当前知识点底部出发，贝塞尔曲线连到关联节点顶部
        path: `M ${primaryNode.cx} ${primaryNode.y + primaryNode.h} C ${primaryNode.cx} ${row2Y - 26}, ${r.cx} ${row2Y - 26}, ${r.cx} ${r.y - 4}`,
      })
    }

    return {
      nodes: [...row1, ...row2],
      width: Math.max(row1Width, row2Width, 240),
      height: related.length > 0 ? row2Y + 30 + pad : row1Y + 42 + pad,
      links,
    }
  }, [primary, prerequisites, related, mastery])

  return (
    <div style={{ overflow: 'hidden', borderRadius: 12, border: '1px solid #5a9e8e26', background: 'linear-gradient(90deg,#f0faf8 0%,#ffffff 60%)', margin: '8px 0' }}>
      {/* 头部 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px 4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#5a7a72' }}>
          <ApartmentOutlined style={{ color: '#5a9e8e', fontSize: 12 }} /> 知识路径图
          <span style={{ fontSize: 10, color: '#9db8b0' }}>点击节点可讲解该知识点</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {LEGEND.map(l => (
            <span key={l.status} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#7A9A92' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_STYLE[l.status].fill, border: `1px solid ${STATUS_STYLE[l.status].stroke}` }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      {/* SVG 图谱：前置链实线箭头 + 关联虚线曲线 + 掌握状态配色节点 + 悬浮预览卡片 */}
      <div style={{ overflowX: 'auto', padding: '4px 8px 8px', position: 'relative' }}>
        <svg width={width} height={height} style={{ display: 'block', minWidth: width }}>
          {/* 箭头定义 */}
          <defs>
            <marker id="kg-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 8 4 L 0 8 z" fill="#5a9e8e" />
            </marker>
          </defs>
          {/* 连线 */}
          {links.map((l, i) => (
            <path key={i} d={l.path} fill="none" stroke={l.dashed ? '#9db8b0' : '#5a9e8e'} strokeWidth={1.5}
              strokeDasharray={l.dashed ? '4 3' : undefined} markerEnd={l.dashed ? undefined : 'url(#kg-arrow)'} opacity={0.75} />
          ))}
          {/* 节点 */}
          {nodes.map(n => {
            const st = STATUS_STYLE[n.status]
            const statusLabel = n.status === 'current' ? '当前知识点' : n.status === 'mastered' ? '已掌握' : n.status === 'learning' ? '学习中' : '未学'
            return (
              <g key={n.name} onClick={() => onExplain(n.name)} onMouseEnter={() => setHoverNode(n)} onMouseLeave={() => setHoverNode(null)} style={{ cursor: 'pointer' }}>
                <title>{n.name}（{statusLabel}）</title>
                <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.status === 'current' ? 10 : 8}
                  fill={st.fill} stroke={st.stroke} strokeWidth={n.status === 'current' ? 2 : 1}
                  style={{ filter: n.status === 'current' ? 'drop-shadow(0 2px 6px rgba(90,158,142,0.35))' : undefined }} />
                <text x={n.cx} y={n.cy + 4} textAnchor="middle"
                  style={{ fontSize: n.status === 'current' ? 13 : 12, fontWeight: n.status === 'current' ? 700 : 500, fill: st.text, pointerEvents: 'none' }}>
                  {truncate(n.name, n.status === 'current' ? 12 : 10)}
                </text>
              </g>
            )
          })}
        </svg>
        {/* 悬浮预览卡片：显示知识点核心说明（上排节点向下弹，下排节点向上弹，避免被容器裁剪） */}
        {hoverNode && (
          <div style={{
            position: 'absolute', left: hoverNode.cx, top: hoverNode.y < 60 ? hoverNode.y + hoverNode.h + 8 : hoverNode.y - 8,
            transform: hoverNode.y < 60 ? 'translateX(-50%)' : 'translate(-50%, -100%)',
            width: 230, background: '#fff', border: '1px solid #5a9e8e40', borderRadius: 10,
            boxShadow: '0 4px 16px rgba(37,88,75,0.14)', padding: '8px 10px', zIndex: 20, pointerEvents: 'none',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_STYLE[hoverNode.status].fill, border: `1px solid ${STATUS_STYLE[hoverNode.status].stroke}`, flexShrink: 0 }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: '#25584B' }}>{hoverNode.name}</span>
              <span style={{ fontSize: 10, color: '#9db8b0' }}>{hoverNode.status === 'current' ? '当前知识点' : hoverNode.status === 'mastered' ? '已掌握' : hoverNode.status === 'learning' ? '学习中' : '未学'}</span>
            </div>
            {hoverNode.description
              ? <div style={{ fontSize: 11, color: '#4a6a62', lineHeight: 1.6 }}>{hoverNode.description}</div>
              : <div style={{ fontSize: 11, color: '#9db8b0', lineHeight: 1.6 }}>点击节点可发起该知识点讲解</div>}
            {typeof hoverNode.difficulty === 'number' && (
              <div style={{ marginTop: 4, fontSize: 10, color: '#7A9A92' }}>难度 {'★'.repeat(Math.min(5, Math.max(1, hoverNode.difficulty)))}{'☆'.repeat(Math.max(0, 5 - Math.min(5, hoverNode.difficulty)))}</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default KnowledgeGraphCard