import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// Public path the app is served from: '/' locally and on a custom domain,
// '/Pesadrama/' on GitHub Pages (set by the deploy workflow).
const base = process.env.BASE_PATH || '/'

// Deploy number, shown in Settings to tell which version a device runs.
const version = `1.0.${process.env.GITHUB_RUN_NUMBER || 'dev'}`

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'PesaDrama',
        short_name: 'pesadrama',
        description: 'Personal weight tracking journal.',
        theme_color: '#100f12',
        background_color: '#100f12',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
