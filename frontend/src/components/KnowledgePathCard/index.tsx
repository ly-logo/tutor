/**
 * 知识图谱路径卡片 - 前置依赖链热力图
 * 点击节点跳转讲解
 */
import React, { useState, useEffect, useCallback } from 'react'
import { Card, Tag, Spin, Empty, Tooltip } from 'antd'
import { BookOutlined, ArrowRightOutlined, FireOutlined } from '@ant-design/icons'
import { API } from '@/config/api'
import client from '@/api/client'
import './index.css'

interface KGNode {
  id: string
  name: string
  difficulty: number
  course: string
  prerequisites: string[]
  estimated_time: number
}

interface PathCardProps {
  knowledgePointId?: string
  onNodeClick?: (nodeId: string) => void
  course?: string
}

// 热力图颜色（难度 1-5）
const HEAT_COLORS = [
  '#E8F5E2', // 1 - 浅绿
  '#C8E6C9', // 2 - 浅绿
  '#FFF9C4', // 3 - 浅黄
  '#FFE0B2', // 4 - 浅橙
  '#FFCDD2', // 5 - 浅红
]

const PathCard: React.FC<PathCardProps> = ({
  knowledgePointId,
  onNodeClick,
  course = 'ml',
}) => {
  const [targetId, setTargetId] = useState(knowledgePointId || '')
  const [pathNodes, setPathNodes] = useState<KGNode[]>([])
  const [loading, setLoading] = useState(false)

  // 获取前置依赖链
  const fetchPath = useCallback(async (target: string) => {
    if (!target) return
    setLoading(true)
    try {
      const res = await client.get(API.kg.path('', target))
      // 尝试解析路径数据
      const data = res.data.data
      if (data?.path && Array.isArray(data.path)) {
        setPathNodes(data.path)
      } else if (data?.nodes && Array.isArray(data.nodes)) {
        setPathNodes(data.nodes)
      } else {
        setPathNodes([])
      }
    } catch {
      setPathNodes([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (targetId) fetchPath(targetId)
  }, [targetId, fetchPath])

  // 获取子图节点详情
  const fetchNodeDetail = useCallback(async (nodeId: string) => {
    try {
      return await client.get(API.kg.nodeDetail(nodeId))
    } catch {
      return null
    }
  }, [])

  return (
    <Card
      title={
        <span>
          <FireOutlined style={{ color: '#5a9e8e', marginRight: 8 }} />
          知识图谱前置路径
        </span>
      }
      size="small"
      className="kg-path-card"
    >
      {loading ? (
        <div style={{ textAlign: 'center', padding: 24 }}>
          <Spin tip="加载知识图谱..." />
        </div>
      ) : pathNodes.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            targetId
              ? '暂无前置依赖数据'
              : '请先在输入栏选择知识点，查看其前置学习路径'
          }
        />
      ) : (
        <div className="kg-heatmap-chain">
          {pathNodes.map((node, idx) => {
            const color = HEAT_COLORS[Math.min(node.difficulty - 1, 4)]
            const isLast = idx === pathNodes.length - 1
            return (
              <React.Fragment key={node.id}>
                {/* 连接线 */}
                {!isLast && (
                  <div className="kg-chain-arrow">
                    <ArrowRightOutlined style={{ color: '#5a9e8e' }} />
                  </div>
                )}

                {/* 节点卡片 */}
                <Tooltip
                  title={`${node.name} · 难度 ${node.difficulty}/5 · 约${node.estimated_time}分钟`}
                >
                  <div
                    className={`kg-chain-node ${isLast ? 'kg-node-target' : ''} ${
                      onNodeClick ? 'kg-node-clickable' : ''
                    }`}
                    style={{ background: color }}
                    onClick={() => {
                      if (onNodeClick) onNodeClick(node.id)
                    }}
                  >
                    <div className="kg-node-header">
                      <BookOutlined style={{ marginRight: 4 }} />
                      <span className="kg-node-name">{node.name}</span>
                      {isLast && <Tag color="green" style={{ marginLeft: 4 }}>目标</Tag>}
                    </div>
                    <div className="kg-node-meta">
                      <Tag color={node.course === 'ml' ? 'green' : 'blue'} style={{ fontSize: 11 }}>
                        {node.course === 'ml' ? '机器学习' : '数据挖掘'}
                      </Tag>
                      <span className="kg-difficulty">
                        {'★'.repeat(Math.min(node.difficulty, 5))}
                        {'☆'.repeat(Math.max(5 - node.difficulty, 0))}
                      </span>
                    </div>
                  </div>
                </Tooltip>
              </React.Fragment>
            )
          })}
        </div>
      )}
    </Card>
  )
}

export default PathCard