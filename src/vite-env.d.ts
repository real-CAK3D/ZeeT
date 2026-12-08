/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_KEY?: string
  readonly VITE_SPOTIFY_CLIENT_ID?: string
  readonly VITE_TURN_URL?: string
  readonly VITE_TURN_USER?: string
  readonly VITE_TURN_PASS?: string
}
