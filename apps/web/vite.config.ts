import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const server = `http://localhost:${process.env.MAKEROOM_PORT ?? 4646}`

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': server,
      '/mcp': server,
      '/ws': { target: server.replace('http', 'ws'), ws: true },
    },
  },
})
