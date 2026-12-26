import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// BASE=./ makes a build that runs from any folder; Vercel uses the default "/".
export default defineConfig({
  base: process.env.BASE ?? '/',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 700, assetsInlineLimit: 0 },
})
