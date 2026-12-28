/** Axios HTTP 客户端 */

import axios from 'axios'
import { message } from 'antd'
import { API } from '@/config/api'

const client = axios.create({
  baseURL: '',  // API 路径已包含完整前缀，避免双重拼接
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// 请求拦截器 - 注入 Token
client.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('access_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// 响应拦截器 - 统一错误处理
client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      const { status, data } = error.response

      switch (status) {
        case 401:
          sessionStorage.removeItem('access_token')
          sessionStorage.removeItem('refresh_token')
          window.location.href = '/login'
          break
        case 403:
          message.error('权限不足')
          break
        case 404:
          // 404 是正常的"资源不存在"响应，由各页面自行处理，不弹错误提示
          break
        case 429:
          message.warning('请求过于频繁，请稍后重试')
          break
        default:
          message.error(data?.detail || '请求失败')
      }
    } else if (error.request) {
      message.error('网络错误，请检查连接')
    }

    return Promise.reject(error)
  }
)

export default client
