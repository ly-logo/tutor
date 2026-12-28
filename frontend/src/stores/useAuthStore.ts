/** 认证状态管理 */

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

// 清理旧版本遗留在 localStorage 的登录态，避免新会话被误判为已登录
try {
  localStorage.removeItem('auth-storage')
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
} catch {}

interface User {
  id: string
  username: string
  role: string
}

interface AuthState {
  user: User | null
  accessToken: string | null
  refreshToken: string | null
  isAuthenticated: boolean
  _hasHydrated: boolean
  portraitCompleted: boolean | null

  login: (username: string, password: string) => Promise<void>
  logout: () => void
  setTokens: (access: string, refresh: string) => void
  setHasHydrated: () => void
  setPortraitCompleted: (v: boolean) => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      _hasHydrated: false,
      portraitCompleted: null,

      setHasHydrated: () => set({ _hasHydrated: true }),
      setPortraitCompleted: (v) => set({ portraitCompleted: v }),

      login: async (username, password) => {
        // 生产环境: 调用 API
        // const response = await client.post(API.auth.login, { username, password })
        const accessToken = 'mock_access_token'
        const refreshToken = 'mock_refresh_token'
        sessionStorage.setItem('access_token', accessToken)
        sessionStorage.setItem('refresh_token', refreshToken)
        set({
          user: { id: `user_${username}`, username, role: 'student' },
          accessToken,
          refreshToken,
          isAuthenticated: true,
        })
      },

      logout: () => {
        sessionStorage.removeItem('access_token')
        sessionStorage.removeItem('refresh_token')
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          isAuthenticated: false,
        })
      },

      setTokens: (access, refresh) => {
        sessionStorage.setItem('access_token', access)
        sessionStorage.setItem('refresh_token', refresh)
        set({ accessToken: access, refreshToken: refresh })
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          if (state.accessToken) {
            sessionStorage.setItem('access_token', state.accessToken)
          }
          if (state.refreshToken) {
            sessionStorage.setItem('refresh_token', state.refreshToken)
          }
        }
      },
    }
  )
)
