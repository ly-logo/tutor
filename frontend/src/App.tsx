import React, { Suspense, lazy, useEffect, useState } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import AppLayout from '@/components/Layout/AppLayout'
import PageLoading from '@/components/Loading/PageLoading'
import { useAuthStore } from '@/stores/useAuthStore'
import client from '@/api/client'
import { API } from '@/config/api'
import './styles/global.css'
import './assets/styles/draggable-assistant.css'
import './assets/styles/introduction.css'

// 清除过期的旧 token（在 App 组件内调用）
const clearExpiredToken = () => {
  const token = localStorage.getItem('access_token')
  if (token) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]))
      if (payload.exp && payload.exp * 1000 < Date.now()) {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
      }
    } catch { /* ignore */ }
  }
}

// 懒加载页面组件
import StartupVideo from '@/components/StartupVideo'
const Login = lazy(() => import('@/pages/Login/index.design'))
const Register = lazy(() => import('@/pages/Register'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Portrait = lazy(() => import('@/pages/Portrait'))
const LearningPath = lazy(() => import('@/pages/LearningPath'))
const NewLogin = lazy(() => import('@/components/Login/Login'))
const KnowledgeGraph = lazy(() => import('@/pages/KnowledgeGraph'))
const Resources = lazy(() => import('@/pages/Resources'))
const Tutoring = lazy(() => import('@/pages/Tutoring'))
const Assessment = lazy(() => import('@/pages/Assessment'))
const ClassroomViewer = lazy(() => import('@/pages/Classroom/ClassroomViewer'))
const AdminDashboard = lazy(() => import('@/pages/AdminDashboard'))
const TerminalStation = lazy(() => import('@/pages/TerminalStation'))

const Introduction = lazy(() => import('@/pages/Introduction/index.final'))
const NotFound = lazy(() => import('@/pages/NotFound'))

// 全局路由守卫组件 - 放在Routes外面，确保所有路由都经过认证检查
const AppGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, _hasHydrated, setHasHydrated, user, portraitCompleted, setPortraitCompleted } = useAuthStore()
  const [guardReady, setGuardReady] = useState(false)

  // 等待zustand持久化数据水合完成
  useEffect(() => {
    const timer = setTimeout(() => {
      setHasHydrated()
      setGuardReady(true)
    }, 80)
    return () => clearTimeout(timer)
  }, [setHasHydrated])

  // 会话级标志：本次访问是否已看过启动视频
  const hasSeenVideo = () => {
    try { return sessionStorage.getItem('startup_video_seen') === '1' } catch { return false }
  }
  const markVideoSeen = () => {
    try { sessionStorage.setItem('startup_video_seen', '1') } catch {}
  }

  // 守卫逻辑：未登录时先播启动视频，再进入登录页
  useEffect(() => {
    if (!guardReady || !_hasHydrated) return

    // 公开路由白名单
    const publicPaths = ['/login', '/new-login', '/register', '/introduction']
    const isPublic = publicPaths.some(p => location.pathname.startsWith(p))
    // 课堂路由独立处理（可能有token参数传入）
    const isClassroom = location.pathname.startsWith('/classroom/')

    if (!isAuthenticated && !isPublic && !isClassroom) {
      if (!hasSeenVideo()) {
        // 未登录且未看过视频 → 强制显示视频组件（不自动跳转）
        return
      }
      navigate('/login', { replace: true })
    }

    // 已登录用户访问登录页时跳转到画像收集（完成画像后才能进入系统）
    if (isAuthenticated && localStorage.getItem('access_token') && (location.pathname === '/login' || location.pathname === '/new-login')) {
      navigate('/portrait', { replace: true })
    }
  }, [_hasHydrated, guardReady, isAuthenticated, location.pathname, navigate])

  // 画像守卫：未完成画像收集前，禁止进入系统其它页面
  useEffect(() => {
    if (!guardReady || !_hasHydrated || !isAuthenticated) return

    const path = location.pathname
    const publicPaths = ['/login', '/new-login', '/register', '/introduction']
    const isPublic = publicPaths.some(p => path.startsWith(p))
    const isClassroom = path.startsWith('/classroom/')
    // 公开页、课堂页、画像页本身不拦截
    if (isPublic || isClassroom || path.startsWith('/portrait')) return
    if (portraitCompleted === true) return
    if (portraitCompleted === false) {
      navigate('/portrait', { replace: true })
      return
    }

    // 尚未确认画像状态 → 查询后端；仅 404（无画像）视为未完成，网络异常不阻断使用
    // Demo mode: skip portrait gate
    setPortraitCompleted(true)
    return
  }, [_hasHydrated, guardReady, isAuthenticated, location.pathname, navigate, portraitCompleted, setPortraitCompleted, user?.id])

  // 水合前显示加载
  if (!guardReady || !_hasHydrated) {
    return <PageLoading />
  }

  // 未登录且未看过启动视频 → 播放全屏视频
  if (!isAuthenticated && !hasSeenVideo()) {
    return (
      <StartupVideo
        onEnded={() => markVideoSeen()}
      />
    )
  }

  return <>{children}</>
}

// 主题配置 — Sage Green / Warm Cream (reference-derived)
const theme = {
  token: {
    colorPrimary: '#5a9e8e',
    colorInfo: '#5a9e8e',
    colorSuccess: '#52c41a',
    colorWarning: '#f0a04b',
    colorError: '#e5534b',
    borderRadius: 10,
    borderRadiusLG: 18,
    colorBgContainer: '#fefdfa',
    colorBgLayout: '#faf8f4',
    colorText: '#111111',
    colorTextSecondary: '#6b7f7a',
    fontFamily: `-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`,
  },
  components: {
    Layout: {
      siderBg: '#f5f7f3',
      headerBg: '#faf8f4',
      bodyBg: '#faf8f4',
    },
    Menu: {
      itemBg: 'transparent',
      itemSelectedBg: '#5a9e8e',
      itemHoverBg: '#e8f2ee',
      itemColor: '#6b7f7a',
      itemSelectedColor: '#ffffff',
      itemHoverColor: '#5a9e8e',
      itemBorderRadius: 10,
    },
    Card: {
      borderRadiusLG: 18,
      padding: 20,
    },
    Button: {
      borderRadius: 10,
      primaryShadow: '0 4px 14px rgba(90,158,142,0.28)',
    },
  },
}

const App: React.FC = () => {
  // 启动时清除过期的旧 token
  useEffect(() => { clearExpiredToken() }, [])
  return (
    <ConfigProvider theme={theme} locale={zhCN}>
      <Suspense fallback={<PageLoading />}>
        <AppGuard>
          <Routes>
            {/* 公开路由 */}
            <Route path="/login" element={<Login />} />
            <Route path="/new-login" element={<NewLogin />} />
            <Route path="/register" element={<Register />} />
            <Route path="/introduction" element={<Introduction />} />

            {/* 互动课堂 - 全屏独立路由，不包裹在 AppLayout 中 */}
            <Route path="/classroom/:classroomId" element={<ClassroomViewer />} />

            {/* 认证路由 (AppLayout 包裹) */}
            <Route path="/" element={<AppLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="portrait" element={<Portrait />} />
              <Route path="path" element={<LearningPath />} />
              <Route path="path/:id" element={<LearningPath />} />
              <Route path="kg" element={<KnowledgeGraph />} />
              <Route path="kg/:course" element={<KnowledgeGraph />} />
              <Route path="resources" element={<Resources />} />
              <Route path="resources/:id" element={<Resources />} />
              <Route path="tutor" element={<Tutoring />} />
              <Route path="assessment" element={<Assessment />} />
              <Route path="admin-dashboard" element={<AdminDashboard />} />
              <Route path="terminal-station" element={<TerminalStation />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </AppGuard>
      </Suspense>
    </ConfigProvider>
  )
}

export default App
