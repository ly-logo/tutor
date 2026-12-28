import React from 'react'
import { Modal, Button, Select } from 'antd'

/** 主题色（与智能辅导页面保持一致） */
const C = { primary: '#5a9e8e', ink: '#25584B', surface: '#f5f7f3', border: '#f0f4ef' }

/** 面板内小按钮基础样式（与页面 btnBase 一致） */
const btnBase: React.CSSProperties = { borderRadius: 12, border: `1px solid ${C.border}`, background: '#fff', padding: '4px 10px', fontSize: 12, color: '#5a7a72', cursor: 'pointer' }

interface ErrorItem {
  id?: string | number
  topic: string
  question?: string
  created_at?: string
}

interface ErrorBookPanelProps {
  /** 面板开关 */
  open: boolean
  /** 关闭面板 */
  onClose: () => void
  /** 全部错题（用于空态判断） */
  errors: ErrorItem[]
  /** 当前筛选后的错题列表 */
  filteredErrors: ErrorItem[]
  /** 知识点筛选值 */
  errorFilter: string
  /** 切换知识点筛选 */
  onFilterChange: (v: string) => void
  /** 筛选下拉选项（去重知识点） */
  errorTopics: string[]
  /** 导出错题 Markdown */
  onExport: () => void
  /** 重讲该知识点 */
  onExplain: (e: ErrorItem) => void
  /** 重做本题（答对自动移除 + 画像同步） */
  onRedo: (e: ErrorItem) => void
}

/**
 * 我的错题本面板（智能辅导页弹窗）
 * 按知识点筛选 / 导出错题 / 重讲 / 重做本题（错题闭环入口）
 */
const ErrorBookPanel: React.FC<ErrorBookPanelProps> = ({ open, onClose, errors, filteredErrors, errorFilter, onFilterChange, errorTopics, onExport, onExplain, onRedo }) => (
  <Modal title={`我的错题本（${filteredErrors.length} 题）`} open={open} onCancel={onClose} footer={null} width={620} centered>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <span style={{ fontSize: 12, color: '#5a7a72' }}>按知识点筛选</span>
      <Select value={errorFilter} onChange={onFilterChange} style={{ width: 200 }} allowClear placeholder="全部知识点" options={errorTopics.map(t => ({ label: t, value: t }))} />
      <Button onClick={onExport} size="small" style={{ borderRadius: 10, borderColor: C.primary, color: C.primary }}>导出错题</Button>
    </div>
    {filteredErrors.length === 0 && <div style={{ fontSize: 13, color: '#9db8b0', textAlign: 'center', padding: '24px 0' }}>{errors.length === 0 ? '错题本还是空的，继续加油！' : '当前筛选下没有错题'}</div>}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '46vh', overflowY: 'auto' }}>
      {filteredErrors.map(e => (
        <div key={e.id || e.topic} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 12px', background: C.surface }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}><span style={{ fontSize: 13, fontWeight: 600, color: C.primary }}>{e.topic}</span><span style={{ fontSize: 10, color: '#9db8b0' }}>{String(e.created_at || '').slice(0, 10) || '—'}</span></div>
          <div style={{ fontSize: 12, color: '#5a7a72', marginBottom: 8, background: '#fff', borderRadius: 8, padding: '6px 8px', whiteSpace: 'pre-wrap' }}>{e.question || '（未记录原题）'}</div>
          <div style={{ display: 'flex', gap: 8 }}><button onClick={() => onExplain(e)} style={{ ...btnBase, borderColor: C.primary, color: C.primary }}>重讲</button><button onClick={() => onRedo(e)} style={{ ...btnBase, borderColor: '#2e7d32', color: '#2e7d32' }}>重做本题</button></div>
        </div>
      ))}
    </div>
  </Modal>
)

export default ErrorBookPanel