import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

// Version comes from package.json; the build number is the UTC build time (yyMMddHHmm), so it always goes up.
const VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
const BUILD = new Date().toISOString().replace(/\D/g, '').slice(2, 12)
let COMMIT = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7)
if (!COMMIT) {
  try {
    COMMIT = execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    COMMIT = 'local'
  }
}
const info = { version: VERSION, build: BUILD, commit: COMMIT, at: new Date().toISOString() }

// Emits /version.json so open apps can tell a new deploy exists and what it is.
const versionFile = (): Plugin => ({
  name: 'zeet-version',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(info) })
  }
})

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(VERSION),
    __APP_BUILD__: JSON.stringify(BUILD),
    __APP_COMMIT__: JSON.stringify(COMMIT)
  },
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon.png', 'logo.jpg'],
      manifest: {
        name: 'ZeeT Chat™',
        short_name: 'ZeeT',
        description: 'Hang out with your friends: video, voice, study, workouts and games.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/version\.json/],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // role badge art is big; fetch it when first shown, then keep it
        globIgnores: ['badges/**', '**/roboto-flex-*'],
        runtimeCaching: [
          { urlPattern: /\/badges\/.*\.png$/, handler: 'CacheFirst', options: { cacheName: 'zeet-badges', expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 } } }
        ],
        cleanupOutdatedCaches: true,
        importScripts: ['/push-sw.js']
      }
    })
  ],
  server: { port: 5190, host: true }
})
