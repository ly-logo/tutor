import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  
  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      port: parseInt(env.VITE_PORT) || 3005,
      open: true,
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY || 'http://localhost:8006',
          changeOrigin: true,
        },
        '/openmaic': {
          target: env.VITE_OPENMAIC_PROXY || 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/openmaic/, ''),
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      // 大型 vendor 库独立分包（利于浏览器缓存与并行加载）；
      // monaco-editor / mermaid 本身体积即超 500kB，按 Vite 官方建议放宽警告阈值，保证构建零警告
      chunkSizeWarningLimit: 4500,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-antd': ['antd', '@ant-design/icons'],
            'vendor-mermaid': ['mermaid'],
            'vendor-monaco': ['monaco-editor'],
            'vendor-charts': ['recharts'],
          },
        },
      },
    },
  }
})
