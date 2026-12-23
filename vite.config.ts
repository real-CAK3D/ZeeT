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

// Which built files the app needs to start (the entry and everything it imports up front). Only these are
// downloaded by every phone on each update; parts loaded later (Bot Room, 3D, map, Admin, stocks, effects)
// are fetched the first time someone opens them, then kept.
const CORE = new Set<string>()
const coreFiles = (): Plugin => ({
  name: 'zeet-core-files',
  generateBundle(_o, bundle) {
    CORE.clear()
    const walk = (f: string) => {
      if (CORE.has(f)) return
      const c = bundle[f]
      if (!c) return
      CORE.add(f)
      if (c.type === 'chunk') {
        c.imports.forEach(walk)
        const meta = (c as unknown as { viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> } }).viteMetadata
        meta?.importedCss?.forEach((x) => CORE.add(x))
      }
    }
    for (const [f, c] of Object.entries(bundle)) if (c.type === 'chunk' && c.isEntry) walk(f)
  }
})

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
    coreFiles(),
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
        navigateFallbackDenylist: [/^\/api\//, /^\/version\.json/, /^\/activity/, /^\/\.well-known/],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // role badge art is big; fetch it when first shown, then keep it
        globIgnores: ['badges/**', 'activity/**', 'pose/**', '**/roboto-flex-*'],
        // keep only what the app needs to start; the rest is cached the first time it's opened (below)
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.filter((e) => !e.url.startsWith('assets/') || CORE.has(e.url) || (CORE.size === 0)),
            warnings: []
          })
        ],
        runtimeCaching: [
          // Form coach model (~20 MB): only downloaded the first time someone opens it, then kept
          { urlPattern: /\/pose\/.+\.(js|wasm|task)$/, handler: 'CacheFirst', options: { cacheName: 'zeet-pose-1', expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 90 } } },
          { urlPattern: /\/badges\/.*\.png$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'zeet-badges-2', expiration: { maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 * 30 } } },
          // file names change with their contents, so a cached copy never goes stale
          { urlPattern: /\/assets\/.+\.(js|css|woff2)$/, handler: 'CacheFirst', options: { cacheName: 'zeet-parts', expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 60 } } }
        ],
        cleanupOutdatedCaches: true,
        importScripts: ['/push-sw.js']
      }
    })
  ],
  server: { port: 5190, host: true }
})
