import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

import { cloudflare } from "@cloudflare/vite-plugin";

// En dev, Vite (5173) sirve el frontend y proxya /api → server Express (3001).
// En prod, `node server.js` sirve el build de /dist + las funciones /api/mid/*.
const API_PORT = process.env.API_PORT || 3001

export default defineConfig({
  plugins: [react(), cloudflare()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://localhost:${API_PORT}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: false,
  },
})