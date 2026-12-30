import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// base 用相对路径：构建产物可以放在任意静态托管的任意子目录下（GitHub Pages / 对象存储 / Nginx）。
// 路由使用 hash（#/reports），因此刷新与直接访问都不需要服务器做 SPA 回退。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    cssTarget: 'safari14',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
