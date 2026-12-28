/**
 * 豆包式一体化输入栏
 * 文本输入 + 图片粘贴(Ctrl+V) + 文件选择(+号) + 底部可插拔技能标签栏
 */
import React, { useState, useRef, useCallback, useEffect } from 'react'
import { Button, Tag, Tooltip } from 'antd'
import {
  SendOutlined, PictureOutlined, PlusOutlined, PaperClipOutlined,
} from '@ant-design/icons'
import './index.css'

export interface SkillTag {
  id: string
  label: string
  type: 'subject' | 'knowledge' | 'action'
  active: boolean
}

export interface TutorInputBarProps {
  onSend: (text: string, image?: string) => void
  onImageSelect?: (base64: string) => void
  disabled?: boolean
  skillTags?: SkillTag[]
  placeholder?: string
}

const SUBJECT_COLORS: Record<string, string> = {
  ml: '#5a9e8e',
  dm: '#667eea',
  general: '#7A9A92',
}

const TutorInputBar: React.FC<TutorInputBarProps> = ({
  onSend,
  onImageSelect,
  disabled,
  skillTags = [],
  placeholder = '输入你的问题，或粘贴图片...',
}) => {
  const [text, setText] = useState('')
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [activeTags, setActiveTags] = useState<Set<string>>(new Set())
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ─── 图片处理 ───
  const processImage = useCallback((base64: string) => {
    setImagePreview(base64)
    onImageSelect?.(base64)
  }, [onImageSelect])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) return

    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      processImage(result)
    }
    reader.readAsDataURL(file)
  }, [processImage])

  // ─── 粘贴图片 ───
  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          const reader = new FileReader()
          reader.onload = () => processImage(reader.result as string)
          reader.readAsDataURL(file)
          e.preventDefault()
          return
        }
      }
    }
  }, [processImage])

  // ─── 拖拽图片 ───
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader()
      reader.onload = () => processImage(reader.result as string)
      reader.readAsDataURL(file)
    }
  }, [processImage])

  // ─── 发送 ───
  const handleSend = useCallback(() => {
    const trimmed = text.trim()
    if (!trimmed && !imagePreview) return
    onSend(trimmed, imagePreview || undefined)
    setText('')
    setImagePreview(null)
    // 重置标签
    setActiveTags(new Set())
  }, [text, imagePreview, onSend])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }, [handleSend])

  // ─── 标签切换 ───
  const toggleTag = useCallback((tagId: string) => {
    setActiveTags(prev => {
      const next = new Set(prev)
      if (next.has(tagId)) next.delete(tagId)
      else next.add(tagId)
      return next
    })
  }, [])

  // ─── 自动调整高度 ───
  useEffect(() => {
    const el = textareaRef.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = Math.min(el.scrollHeight, 160) + 'px'
    }
  }, [text])

  // ─── 过滤活跃标签 ───
  const filteredTags = skillTags.filter(t => activeTags.has(t.id) || t.type === 'subject')

  return (
    <div className="tutor-input-bar" onDrop={handleDrop} onDragOver={e => e.preventDefault()}>
      {/* 图片预览 */}
      {imagePreview && (
        <div className="input-image-preview">
          <img src={imagePreview} alt="预览" className="preview-thumb" />
          <button className="remove-image" onClick={() => { setImagePreview(null); onImageSelect?.('') }}>
            ✕
          </button>
        </div>
      )}

      {/* 输入区 */}
      <div className="input-row">
        <div className="input-actions-left">
          <Tooltip title="上传图片">
            <Button
              type="text"
              icon={<PictureOutlined />}
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled}
            />
          </Tooltip>
          <Tooltip title="附件">
            <Button
              type="text"
              icon={<PaperClipOutlined />}
              disabled={disabled}
            />
          </Tooltip>
        </div>

        <textarea
          ref={textareaRef}
          className="input-textarea"
          placeholder={placeholder}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled}
          rows={1}
        />

        <div className="input-actions-right">
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={handleSend}
            disabled={disabled || (!text.trim() && !imagePreview)}
            className="send-btn"
          >
            发送
          </Button>
        </div>
      </div>

      {/* 隐藏文件输入 */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileSelect}
      />

      {/* 技能标签栏 */}
      {filteredTags.length > 0 && (
        <div className="skill-tag-bar">
          {filteredTags.map(tag => (
            <Tag
              key={tag.id}
              color={SUBJECT_COLORS[tag.type === 'subject' ? tag.id : 'general']}
              className={`skill-tag ${activeTags.has(tag.id) ? 'skill-tag-active' : ''}`}
              onClick={() => toggleTag(tag.id)}
            >
              {tag.label}
            </Tag>
          ))}
          <Tag
            className="skill-tag skill-tag-add"
            onClick={() => fileInputRef.current?.click()}
          >
            <PlusOutlined /> 更多
          </Tag>
        </div>
      )}
    </div>
  )
}

export default TutorInputBar