import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// 網站部署在 https://kaojia.github.io/beauty-log/
export default defineConfig({
  base: '/beauty-log/',
  plugins: [react(), tailwindcss()],
})
