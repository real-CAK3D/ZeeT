/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
declare const __APP_VERSION__: string
declare const __APP_BUILD__: string
declare const __APP_COMMIT__: string
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_KEY?: string
  readonly VITE_SPOTIFY_CLIENT_ID?: string
  readonly VITE_TURN_URL?: string
  readonly VITE_TURN_USER?: string
  readonly VITE_TURN_PASS?: string
}
