import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/mauli-192.png', 'icons/apple-touch-icon.png', 'push-handler.js'],
      manifest: {
        id: './',
        name: 'Mauli – rodinný priestor',
        short_name: 'Mauli',
        description: 'Mauli – rodinný priestor na každodenný život.',
        lang: 'sk',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#eaf6ff',
        background_color: '#f5fbff',
        icons: [
          { src: 'icons/mauli-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/mauli-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/mauli-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['push-handler.js'],
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        globIgnores: ['**/tesseract-core-*'],
      },
    }),
  ],
  // The GitHub Pages project path will be set after the repository is confirmed.
  base: '/',
})

