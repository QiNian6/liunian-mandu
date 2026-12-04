import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    // 构建产物直接输出到上一级的 public 目录
    // 源码目录在 流年漫渡\源码\，所以 ../public = 流年漫渡\public\
    outDir: '../public',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      // 开发时把 /api 转发到本地后端
      '/api': { target: 'http://127.0.0.1:5000', changeOrigin: true },
    },
  },
})
