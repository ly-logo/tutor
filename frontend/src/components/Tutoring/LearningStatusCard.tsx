import React from 'react'
import { AimOutlined, CloseOutlined } from '@ant-design/icons'

/** 主题色（与智能辅导页面保持一致） */
const C = { primary: '#5a9e8e', ink: '#25584B', surface: '#f5f7f3', border: '#f0f4ef' }

/** 学习时长格式化：X分XX秒 / XX秒（学情悬浮卡实时展示） */
const fmtDuration = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  return m > 0 ? `${m} 分 ${String(s % 60).padStart(2, '0')} 秒` : `${s} 秒`
}

interface LearningStatusCardProps {
  /** 展开/收起状态 */
  open: boolean
  /** 切换展开状态 */
  onToggle: (open: boolean) => void
  /** 本次学习时长（毫秒，随 1s tick 实时刷新） */
  durationMs: number
  /** 已覆盖知识点（去重） */
  coveredKps: string[]
  /** 当前预估掌握度（0-95） */
  estMastery: number
  /** 当前教学阶段（识别/讲解/举例/练习/总结） */
  stage: string
}

/**
 * 实时学情悬浮卡（对话区右侧，可收起）
 * 实时展示本次学习时长、已覆盖知识点数、当前预估掌握度，数据随对话进度动态更新
 */
const LearningStatusCard: React.FC<LearningStatusCardProps> = ({ open, onToggle, durationMs, coveredKps, estMastery, stage }) => {
  if (!open) {
    return (
      <button onClick={() => onToggle(true)} title="展开实时学情卡" style={{ position: 'absolute', top: 76, right: 16, zIndex: 15, width: 36, height: 36, borderRadius: '50%', border: `1px solid ${C.border}`, background: '#fff', color: C.primary, cursor: 'pointer', boxShadow: '0 4px 12px rgba(37,88,75,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}><AimOutlined /></button>
    )
  }
  return (
    <div className="msg-in" style={{ position: 'absolute', top: 76, right: 16, width: 200, zIndex: 15, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 14, boxShadow: '0 8px 24px rgba(37,88,75,0.10)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: `${C.primary}10`, borderBottom: `1px solid ${C.border}` }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: C.ink, display: 'flex', alignItems: 'center', gap: 6 }}><AimOutlined style={{ color: C.primary }} /> 实时学情</span>
        <button onClick={() => onToggle(false)} title="收起学情卡" style={{ border: 'none', background: 'none', color: '#9db8b0', cursor: 'pointer', fontSize: 12 }}><CloseOutlined /></button>
      </div>
      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 11, color: '#7a8a84' }}>
          <span>🕐 本次学习时长</span>
          <span style={{ fontVariantNumeric: 'tabular-nums', color: C.ink, fontWeight: 600 }}>{fmtDuration(durationMs)}</span>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#7a8a84', marginBottom: 4 }}>
            <span>📖 已覆盖知识点</span>
            <span style={{ color: C.ink, fontWeight: 600 }}>{coveredKps.length} 个</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {coveredKps.length === 0 && <span style={{ fontSize: 10, color: '#bcc8c2' }}>开始对话后自动累计</span>}
            {coveredKps.slice(0, 4).map(k => <span key={k} style={{ fontSize: 10, background: `${C.primary}14`, color: C.primary, borderRadius: 6, padding: '1px 6px' }}>{k.length > 8 ? k.slice(0, 8) + '…' : k}</span>)}
            {coveredKps.length > 4 && <span style={{ fontSize: 10, color: '#9db8b0' }}>+{coveredKps.length - 4}</span>}
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#7a8a84', marginBottom: 4 }}>
            <span>🎯 当前预估掌握度</span>
            <span style={{ color: C.primary, fontWeight: 700 }}>{estMastery}%</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: C.surface, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${estMastery}%`, background: `linear-gradient(90deg,${C.primary},#7ECFBF)`, borderRadius: 3, transition: 'width .4s ease' }} />
          </div>
          <div style={{ fontSize: 10, color: '#9db8b0', marginTop: 4 }}>当前阶段：{stage}</div>
        </div>
      </div>
    </div>
  )
}

export default LearningStatusCard