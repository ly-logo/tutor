/**
 * 交互式解题白板
 * 手写画布 + 步骤 AI 校验
 */
import React, { useRef, useState, useEffect, useCallback } from 'react'
import { Button, Steps, Tag, message } from 'antd'
import {
  CheckOutlined, CloseOutlined, ClearOutlined, ArrowRightOutlined,
  EditOutlined,
} from '@ant-design/icons'
import { API } from '@/config/api'
import client from '@/api/client'
import './index.css'

export interface WhiteboardStep {
  index: number
  content: string
  isCorrect?: boolean
  feedback?: string
  validated: boolean
}

export interface SolveWhiteboardProps {
  knowledgePointId?: string
  onComplete?: (result: string) => void
  initialSteps?: WhiteboardStep[]
}

const SolveWhiteboard: React.FC<SolveWhiteboardProps> = ({
  knowledgePointId,
  onComplete,
  initialSteps = [],
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const isDrawing = useRef(false)
  const lastPoint = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const sessionIdRef = useRef<string>(`wb_${Date.now()}`)

  const [steps, setSteps] = useState<WhiteboardStep[]>(initialSteps)
  const [currentStep, setCurrentStep] = useState(0)
  const [isValidating, setIsValidating] = useState(false)
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const [penColor, setPenColor] = useState('#25584B')
  const [penSize, setPenSize] = useState(3)

  // ─── Canvas 初始化 ───
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctxRef.current = ctx
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // 白色背景
    ctx.fillStyle = '#fefdfa'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }, [])

  // ─── 绘图事件 ───
  const getPos = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    let clientX: number, clientY: number
    if ('touches' in e) {
      clientX = e.touches[0].clientX
      clientY = e.touches[0].clientY
    } else {
      clientX = e.clientX
      clientY = e.clientY
    }
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    }
  }, [])

  const startDraw = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    isDrawing.current = true
    lastPoint.current = getPos(e)
  }, [getPos])

  const draw = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing.current || !ctxRef.current) return
    const ctx = ctxRef.current
    const pos = getPos(e)

    ctx.beginPath()
    ctx.moveTo(lastPoint.current.x, lastPoint.current.y)
    ctx.lineTo(pos.x, pos.y)

    if (tool === 'eraser') {
      ctx.strokeStyle = '#fefdfa'
      ctx.lineWidth = penSize * 4
    } else {
      ctx.strokeStyle = penColor
      ctx.lineWidth = penSize
    }
    ctx.stroke()

    lastPoint.current = pos
  }, [tool, penColor, penSize, getPos])

  const endDraw = useCallback(() => {
    isDrawing.current = false
  }, [])

  // ─── 工具操作 ───
  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = ctxRef.current
    if (!canvas || !ctx) return
    ctx.fillStyle = '#fefdfa'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }, [])

  // ─── 导出画布为 base64（用于步骤校验） ───
  const exportCanvas = useCallback((): string => {
    const canvas = canvasRef.current
    if (!canvas) return ''
    return canvas.toDataURL('image/png')
  }, [])

  // ─── 步骤校验 ───
  const validateCurrentStep = useCallback(async () => {
    if (currentStep >= steps.length && steps.length === 0) return
    setIsValidating(true)
    try {
      // OCR 简化：用画布截图作为步骤内容（实际项目可接入 OCR）
      const stepContent = exportCanvas()
      const res = await client.post(API.tutor.agentWhiteboardValidate, {
        session_id: sessionIdRef.current,
        step_index: currentStep + 1,
        step_content: `[手写内容截图] ${stepContent.substring(0, 100)}...`,
        expected_answer: '',
      })
      const data = res.data.data
      const newStep: WhiteboardStep = {
        index: currentStep + 1,
        content: `步骤 ${currentStep + 1}`,
        isCorrect: data.is_correct,
        feedback: data.feedback,
        validated: true,
      }
      setSteps(prev => [...prev, newStep])
      setCurrentStep(prev => prev + 1)
      clearCanvas()

      if (data.is_correct) {
        message.success('步骤正确！')
      } else {
        message.warning(data.feedback || '步骤有误，请检查')
      }
    } catch {
      message.error('校验请求失败')
    } finally {
      setIsValidating(false)
    }
  }, [currentStep, steps.length, exportCanvas, clearCanvas])

  const addStep = useCallback(() => {
    setSteps(prev => [...prev, {
      index: prev.length + 1,
      content: `步骤 ${prev.length + 1}`,
      validated: false,
    }])
    setCurrentStep(prev => prev + 1)
    clearCanvas()
  }, [clearCanvas])

  return (
    <div className="solve-whiteboard">
      {/* 步骤进度 */}
      <div className="wb-steps">
        <Steps
          size="small"
          current={currentStep}
          items={steps.map((s, i) => ({
            title: `步骤 ${s.index}`,
            status: s.validated
              ? (s.isCorrect ? 'finish' : 'error')
              : (i === currentStep ? 'process' : 'wait'),
          }))}
        />
      </div>

      {/* 画布工具栏 */}
      <div className="wb-toolbar">
        <div className="wb-tool-group">
          <Button
            type={tool === 'pen' ? 'primary' : 'default'}
            icon={<EditOutlined />}
            onClick={() => setTool('pen')}
            size="small"
          >
            画笔
          </Button>
          <Button
            type={tool === 'eraser' ? 'primary' : 'default'}
            icon={<ClearOutlined />}
            onClick={() => setTool('eraser')}
            size="small"
          >
            橡皮
          </Button>
        </div>

        <div className="wb-tool-group">
          <input
            type="color"
            value={penColor}
            onChange={e => setPenColor(e.target.value)}
            className="color-picker"
          />
          <input
            type="range"
            min="1"
            max="10"
            value={penSize}
            onChange={e => setPenSize(Number(e.target.value))}
            className="size-picker"
          />
        </div>

        <div className="wb-tool-group">
          <Button
            icon={<ClearOutlined />}
            onClick={clearCanvas}
            size="small"
          >
            清空
          </Button>
          <Button
            type="primary"
            icon={<CheckOutlined />}
            onClick={addStep}
            size="small"
          >
            下一步
          </Button>
          <Button
            type="primary"
            icon={<ArrowRightOutlined />}
            onClick={validateCurrentStep}
            loading={isValidating}
            disabled={currentStep >= steps.length}
            size="small"
          >
            校验当前步骤
          </Button>
        </div>
      </div>

      {/* 画布区域 */}
      <div className="wb-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={680}
          height={360}
          className="wb-canvas"
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={endDraw}
        />
      </div>

      {/* 步骤列表 */}
      {steps.length > 0 && (
        <div className="wb-step-list">
          {steps.map((step) => (
            <div
              key={step.index}
              className={`wb-step-item ${step.validated ? (step.isCorrect ? 'correct' : 'wrong') : ''}`}
            >
              <span className="step-index">{step.index}</span>
              <span className="step-content">{step.content}</span>
              {step.validated && (
                step.isCorrect
                  ? <Tag color="green" icon={<CheckOutlined />}>正确</Tag>
                  : <Tag color="red" icon={<CloseOutlined />}>需修正</Tag>
              )}
              {step.feedback && (
                <span className="step-feedback">{step.feedback}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default SolveWhiteboard