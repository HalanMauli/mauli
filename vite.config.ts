import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // The GitHub Pages project path will be set after the repository is confirmed.
  base: '/',
})
