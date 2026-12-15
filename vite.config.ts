import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export const SERVER_PORT = 5174

export default defineConfig({
  plugins: [react()],
  server: {
    // Règle 7 : uniquement sur cette machine.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${SERVER_PORT}` },
  },
  preview: { host: '127.0.0.1' },
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    environment: 'node',
  },
})
