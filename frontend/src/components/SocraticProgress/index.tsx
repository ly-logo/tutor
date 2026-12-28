/**
 * 苏格拉底引导进度条 + 错题本
 * 阶梯式提问进度、连续答错 3 次自动放弃引导
 */
import React, { useState } from 'react'
import { Card, Tag, Button, Empty, Tooltip } from 'antd'
import {
  CheckCircleOutlined, CloseCircleOutlined, BulbOutlined,
  ExclamationCircleOutlined, FileTextOutlined, ExportOutlined,
} from '@ant-design/icons'
import './index.css'

// ─── 苏格拉底进度条 ───

interface SocraticProgressProps {
  currentStep: number
  totalSteps: number
  wrongCount: number
  onAbandon?: () => void
  autoSwitch?: boolean
}

const STEPS = ['识别问题', '概念讲解', '举例说明', '练习巩固', '总结复盘']

const SocraticProgress: React.FC<SocraticProgressProps> = ({
  currentStep,
  totalSteps,
  wrongCount,
  onAbandon,
  autoSwitch,
}) => {
  const nearThreeWrong = wrongCount >= 3

  return (
    <Card
      size="small"
      className="socratic-progress"
      title={
        <span>
          <BulbOutlined style={{ color: '#667eea', marginRight: 8 }} />
          苏格拉底引导进度
        </span>
      }
    >
      {/* 进度条 */}
      <div className="sp-steps">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1
          const isCompleted = stepNum < currentStep
          const isCurrent = stepNum === currentStep
          const isError = isCurrent && wrongCount > 0

          return (
            <div
              key={idx}
              className={`sp-step ${isCompleted ? 'sp-step-done' : ''} ${
                isCurrent ? 'sp-step-active' : ''
              } ${isError ? 'sp-step-error' : ''}`}
            >
              <div className="sp-step-dot">
                {isCompleted ? (
                  <CheckCircleOutlined />
                ) : isError ? (
                  <CloseCircleOutlined style={{ color: '#ff4d4f' }} />
                ) : (
                  stepNum
                )}
              </div>
              <span className="sp-step-label">{label}</span>
            </div>
          )
        })}
      </div>

      {/* 状态提示 */}
      <div className="sp-status">
        {autoSwitch && (
          <Tag color="orange" icon={<ExclamationCircleOutlined />}>
            引导已切换为直接讲解模式
          </Tag>
        )}
        {nearThreeWrong && !autoSwitch && (
          <Tag color="red" icon={<ExclamationCircleOutlined />}>
            连续答错 3 次，将自动切换为直接讲解
          </Tag>
        )}
        {wrongCount > 0 && wrongCount < 3 && (
          <span className="sp-wrong-hint">
            答错 {wrongCount} 次，继续加油！
          </span>
        )}
      </div>

      {/* 操作按钮 */}
      <div className="sp-actions">
        <Button
          size="small"
          type="text"
          onClick={onAbandon}
          disabled={!onAbandon}
        >
          放弃引导，查看完整答案
        </Button>
      </div>
    </Card>
  )
}

export { SocraticProgress }


// ─── 错题本 ───

export interface ErrorItem {
  id: string
  question: string
  knowledge_point: string
  wrong_answer?: string
  correct_answer?: string
  timestamp: string
  source: 'tutor' | 'practice'
}

interface ErrorBookProps {
  errors: ErrorItem[]
  onExport?: () => void
  onReview?: (item: ErrorItem) => void
}

const ErrorBook: React.FC<ErrorBookProps> = ({ errors, onExport, onReview }) => {
  if (errors.length === 0) {
    return (
      <Card
        size="small"
        className="error-book"
        title={
          <span>
            <FileTextOutlined style={{ marginRight: 8 }} />
            错题本
          </span>
        }
      >
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无错题记录" />
      </Card>
    )
  }

  return (
    <Card
      size="small"
      className="error-book"
      title={
        <span>
          <FileTextOutlined style={{ marginRight: 8 }} />
          错题本
          <Tag color="red" style={{ marginLeft: 8 }}>{errors.length}</Tag>
        </span>
      }
      extra={
        onExport && (
          <Button
            size="small"
            icon={<ExportOutlined />}
            onClick={onExport}
          >
            导出复习讲义
          </Button>
        )
      }
    >
      <div className="error-list">
        {errors.map((item) => (
          <div
            key={item.id}
            className={`error-item ${item.source === 'practice' ? 'error-item-practice' : ''}`}
          >
            <div className="error-item-header">
              <Tag color={item.source === 'practice' ? 'blue' : 'purple'}>
                {item.source === 'practice' ? '练习' : '辅导'}
              </Tag>
              <span className="error-kp">{item.knowledge_point || '未分类'}</span>
              <span className="error-time">
                {new Date(item.timestamp).toLocaleDateString('zh-CN')}
              </span>
            </div>

            <div className="error-question">{item.question}</div>

            {item.wrong_answer && (
              <div className="error-answer error-answer-wrong">
                <CloseCircleOutlined style={{ marginRight: 4, color: '#ff4d4f' }} />
                你的答案：{item.wrong_answer}
              </div>
            )}

            {item.correct_answer && (
              <div className="error-answer error-answer-correct">
                <CheckCircleOutlined style={{ marginRight: 4, color: '#52c41a' }} />
                正确答案：{item.correct_answer}
              </div>
            )}

            {onReview && (
              <div className="error-actions">
                <Button
                  size="small"
                  type="link"
                  onClick={() => onReview(item)}
                >
                  查看解析
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  )
}

export default ErrorBook