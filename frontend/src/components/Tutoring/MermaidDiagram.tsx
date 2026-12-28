import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CheckOutlined, CopyOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons'

interface MermaidDiagramProps {
  code: string
  /** 渲染失败时是否显示重试按钮（默认显示） */
  showRetry?: boolean
}

// ============ mindmap → graph TD 转换 ============
// vite dev 环境下 mermaid 的 mindmap 渲染器依赖 node assert 模块（被 shim 掉），
// 会抛 "strictEqual is not a function"。前端兜底：把 mindmap 缩进语法转成 graph TD 流程图渲染。

/** 去掉 mermaid 节点形状包裹：((x)) / (x) / [x] / [[x]] / {x}，以及 id((label)) 形式 */
function stripShape(s: string): string {
  let t = s.trim()
  const m = t.match(/^[\w\u4e00-\u9fff-]+(\(\(.*\)\)|\[\[.*\]\]|\(.*\)|\[.*\]|\{.*\})$/s)
  if (m) t = m[1]
  const pairs: Array<[string, string]> = [['[[', ']]'], ['((', '))'], ['(', ')'], ['[', ']'], ['{', '}']]
  let changed = true
  while (changed) {
    changed = false
    for (const [a, b] of pairs) {
      if (t.startsWith(a) && t.endsWith(b) && t.length >= a.length + b.length) {
        t = t.slice(a.length, t.length - b.length).trim()
        changed = true
      }
    }
  }
  return t || s.trim()
}

function mindmapToGraph(code: string): string {
  const lines = code.split('\n').map(l => l.replace(/\t/g, '  ')).filter(l => l.trim())
  if (lines.length && lines[0].trim().toLowerCase() === 'mindmap') lines.shift()
  if (!lines.length) return code
  const labels: string[] = []
  const edges: string[] = []
  const stack: Array<{ indent: number; id: string }> = []
  let idc = 0
  for (const line of lines) {
    const indent = line.length - line.trimStart().length
    const label = stripShape(line.trim()).replace(/"/g, "'")
    const id = 'n' + idc++
    labels.push(`${id}["${label}"]`)
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
    if (stack.length) edges.push(`${stack[stack.length - 1].id} --> ${id}`)
    stack.push({ indent, id })
  }
  return 'graph TD\n  ' + labels.join('\n  ') + '\n  ' + edges.join('\n  ')
}

/**
 * 渲染 Mermaid 代码为高清矢量 SVG。
 * 动态 import mermaid（避免首屏加载），securityLevel=strict 防注入。
 * 渲染失败时降级显示提示文字 + 重试按钮 + 源码，禁止直接输出纯代码字符串。
 */
const MermaidDiagram: React.FC<MermaidDiagramProps> = ({ code, showRetry = true }) => {
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const idRef = useRef(`mermaid-${Math.random().toString(36).slice(2, 10)}`)

  const copySource = useCallback(() => {
    navigator.clipboard?.writeText(code).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1500) },
      () => {},
    )
  }, [code])

  useEffect(() => {
    let cancelled = false
    setSvg(null)
    setError(false)

    ;(async () => {
      try {
        const mermaid = (await import('mermaid')).default
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          theme: 'base',
          themeVariables: {
            primaryColor: '#e8f5f1',
            primaryTextColor: '#1a3a32',
            primaryBorderColor: '#5a9e8e',
            lineColor: '#5a9e8e',
            fontFamily: 'inherit',
          },
        })
        // mindmap 语法在 dev 环境渲染器有兼容问题，转成 graph TD 渲染
        const finalCode = code.trimStart().startsWith('mindmap') ? mindmapToGraph(code) : code
        const { svg: rendered } = await Promise.race([
          mermaid.render(idRef.current + (attempt > 0 ? `-r${attempt}` : ''), finalCode),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Mermaid render timeout')), 10000)),
        ])
        if (!cancelled) setSvg(rendered)
      } catch (e) {
        console.error('Mermaid render failed:', e)
        if (!cancelled) setError(true)
      }
    })()

    return () => { cancelled = true }
  }, [code, attempt])

  // 渲染失败：降级提示 + 重试 + 源码查看（禁止裸代码直出）
  if (error) {
    return (
      <div style={{ borderRadius: 10, border: '1px solid #f5e6b8', background: '#fffaf0', padding: 10, margin: '8px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#9a7b2e' }}>
          <WarningOutlined /> 示意图渲染失败，请重试或查看源码
        </div>
        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
          {showRetry && (
            <button onClick={() => setAttempt(a => a + 1)} style={{ display: 'flex', alignItems: 'center', gap: 4, borderRadius: 6, border: 'none', background: '#5a9e8e', padding: '3px 10px', fontSize: 11, fontWeight: 500, color: '#fff', cursor: 'pointer' }}>
              <ReloadOutlined /> 重试渲染
            </button>
          )}
          <button onClick={copySource} style={{ display: 'flex', alignItems: 'center', gap: 4, borderRadius: 6, border: `1px solid ${copied ? '#5a9e8e40' : '#e0ebe6'}`, background: copied ? '#e8f5f1' : '#fff', padding: '3px 10px', fontSize: 11, color: copied ? '#3A6B5E' : '#7A9A92', cursor: 'pointer' }}>
            {copied ? <CheckOutlined /> : <CopyOutlined />} {copied ? '已复制' : '复制源码'}
          </button>
          <button onClick={() => setShowSource(v => !v)} style={{ borderRadius: 6, border: '1px solid #e0ebe6', background: '#fff', padding: '3px 10px', fontSize: 11, color: '#7A9A92', cursor: 'pointer' }}>
            {showSource ? '收起源码' : '查看源码'}
          </button>
        </div>
        {showSource && (
          <pre style={{ marginTop: 8, maxHeight: 192, overflow: 'auto', borderRadius: 8, background: '#fff', padding: 10, fontSize: 11, lineHeight: 1.7, color: '#3A6B5E', margin: '8px 0 0' }}>{code}</pre>
        )}
      </div>
    )
  }

  if (!svg) {
    return (
      <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, background: '#f7faf9', margin: '8px 0' }}>
        <span style={{ fontSize: 12, color: '#7A9A92' }}>示意图渲染中…</span>
      </div>
    )
  }

  return (
    <div style={{ overflow: 'hidden', borderRadius: 10, border: '1px solid #eef2ef', background: '#fff', margin: '8px 0' }}>
      {/* 头部：复制源码 / 查看源码 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f0f4ef', background: '#fafcfa', padding: '4px 12px' }}>
        <span style={{ fontSize: 10, fontWeight: 500, textTransform: 'uppercase', letterSpacing: 1, color: '#9db8b0' }}>Mermaid 示意图</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button onClick={copySource} title="复制 Mermaid 源码" style={{ display: 'flex', alignItems: 'center', gap: 3, border: 'none', background: 'none', padding: '2px 6px', fontSize: 10, cursor: 'pointer', color: copied ? '#5a9e8e' : '#9db8b0', borderRadius: 4 }}>
            {copied ? <CheckOutlined /> : <CopyOutlined />} {copied ? '已复制' : '复制源码'}
          </button>
          <button onClick={() => setShowSource(v => !v)} style={{ border: 'none', background: 'none', padding: '2px 6px', fontSize: 10, color: '#9db8b0', cursor: 'pointer', borderRadius: 4 }}>
            {showSource ? '收起源码' : '查看源码'}
          </button>
        </div>
      </div>
      <div style={{ overflowX: 'auto', padding: 16 }} dangerouslySetInnerHTML={{ __html: svg }} />
      {showSource && (
        <pre style={{ maxHeight: 192, overflow: 'auto', borderTop: '1px solid #f0f4ef', background: '#fafcfa', padding: 12, fontSize: 11, lineHeight: 1.7, color: '#3A6B5E', margin: 0 }}>{code}</pre>
      )}
    </div>
  )
}

export default MermaidDiagram