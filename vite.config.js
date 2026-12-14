import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ isSsrBuild }) => ({
  // Public assets only belong in the client output, not the rendering tool.
  build: { copyPublicDir: !isSsrBuild },
  plugins: [react()],
  test: {
    globals: true,
    environment: 'node',
    passWithNoTests: true,
  },
}))
