// zt-drop: Drops on home screen widgets (Android app).
//  - pg_net (x-hook-secret) {wake: uid}: Firebase push to each of that person's linked phones, so their widget refreshes now
//  - pg_net (x-hook-secret) {tidy: true}: deletes drops (and their pictures) older than 7 days, and leftover chat backup files
//  - pg_net (x-hook-secret) {wake_chat: [uid]}: push to phones that show the Chats widget (a new room message)
//  - a phone's widget {key}: the newest drop for that phone's owner, with a short-lived link to the picture
//  - Android 1.4+ {key, w: ['drop','chat','stats','gang','quick'], today}: also Chats, My stats and Who's on
// The Firebase service account lives in zt_fcm_cfg (service role only); it never leaves this function.
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const json = (b: unknown, status = 200) => Response.json(b, { status })

type SA = { project_id: string; client_email: string; private_key: string }
let sa: SA | null = null
let tok: { v: string; exp: number } | null = null

const b64u = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b)
  let s = ''
  for (const x of bytes) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Google OAuth token for FCM, signed with the service account (cached ~55 min)
async function fcmToken(): Promise<string> {
  if (tok && tok.exp > Date.now() + 60_000) return tok.v
  if (!sa) {
    const { data } = await sb.from('zt_fcm_cfg').select('sa').eq('id', 1).single()
    if (!data?.sa) throw new Error('Firebase not set up')
    sa = data.sa as SA
  }
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))
  const sig = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claim}`)))
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` })
  })
  const j = await r.json()
  if (!j.access_token) throw new Error('Google token failed: ' + (j.error_description || j.error || r.status))
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 - 5 * 60_000 }
  return tok.v
}

async function wake(uid: string | string[], kind = 'drop') {
  let q = sb.from('zt_drop_devices').select('key_hash, fcm').not('fcm', 'is', null)
  q = Array.isArray(uid) ? q.in('user_id', uid.slice(0, 500)) : q.eq('user_id', uid)
  if (kind === 'chat') q = q.contains('widgets', ['chat'])
  const { data: devs } = await q
  if (!devs?.length) return 0
  const t = await fcmToken()
  let sent = 0
  for (const d of devs) {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa!.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token: d.fcm, data: { t: kind }, android: { priority: kind === 'drop' ? 'HIGH' : 'NORMAL', ttl: kind === 'drop' ? '86400s' : '600s', collapse_key: kind } } })
    })
    if (r.ok) sent++
    else {
      const e = await r.text()
      // phone uninstalled ZeeT or the token is old: forget it
      if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(e)) await sb.from('zt_drop_devices').update({ fcm: null }).eq('key_hash', d.key_hash)
      else console.error('fcm failed', r.status, e.slice(0, 200))
    }
  }
  return sent
}

async function tidy() {
  const cut = new Date(Date.now() - 7 * 864e5).toISOString()
  const { data: old } = await sb.from('zt_drops').select('id, img').lt('created_at', cut).limit(1000)
  const imgs = [...new Set((old || []).map((d) => d.img))]
  // a picture sent to several people has one row each, all the same age, so they go together
  for (let i = 0; i < imgs.length; i += 100) await sb.storage.from('zt-drops').remove(imgs.slice(i, i + 100))
  if (old?.length) await sb.from('zt_drops').delete().in('id', old.map((d) => d.id))
  // pictures nobody has a drop for anymore (deleted from inboxes, removed accounts)
  const { data: orphans } = await sb.rpc('zt_drop_orphans')
  const gone = (orphans || []) as string[]
  for (let i = 0; i < gone.length; i += 100) await sb.storage.from('zt-drops').remove(gone.slice(i, i + 100))
  // chat backup files whose owner deleted their account or turned backup off
  const { data: bk } = await sb.rpc('zt_backup_orphans')
  const left = (bk || []) as string[]
  for (let i = 0; i < left.length; i += 100) await sb.storage.from('zt-backup').remove(left.slice(i, i + 100))
  return (old?.length ?? 0) + gone.length + left.length
}

async function sha256(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const KINDS = ['drop', 'chat', 'stats', 'gang', 'quick']
async function latest(key: string, w?: unknown, today?: unknown) {
  const kinds = Array.isArray(w) ? [...new Set(w.filter((k) => KINDS.includes(k as string)))] as string[] : null
  const up: Record<string, unknown> = { last_at: new Date().toISOString() }
  if (kinds) up.widgets = kinds
  const { data: dev } = await sb.from('zt_drop_devices').update(up).eq('key_hash', await sha256(key)).select('user_id').maybeSingle()
  if (!dev) return json({ error: 'unlinked' }, 401)
  let extra: Record<string, unknown> = {}
  if (kinds && kinds.some((k) => k !== 'drop' && k !== 'quick')) {
    const day = typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10)
    const { data } = await sb.rpc('zt_widget_data', { p_uid: dev.user_id, p_today: day })
    extra = (data as Record<string, unknown>) || {}
  }
  const { data: rows } = await sb.from('zt_drops').select('id, from_id, kind, img, caption, created_at').eq('to_id', dev.user_id).order('created_at', { ascending: false }).limit(1)
  const d = rows?.[0]
  if (!d) return json({ drop: null, ...extra })
  const [{ data: p }, { data: url }] = await Promise.all([
    sb.from('zt_profiles').select('display_name').eq('id', d.from_id).maybeSingle(),
    sb.storage.from('zt-drops').createSignedUrl(d.img, 600)
  ])
  return json({ drop: { id: d.id, from: p?.display_name || 'Someone', kind: d.kind, caption: d.caption, at: d.created_at, img: url?.signedUrl }, ...extra })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'post only' }, 405)
  const body = await req.json().catch(() => ({}))
  const hook = req.headers.get('x-hook-secret')
  try {
    if (hook) {
      const { data: cfg } = await sb.from('zt_push_keys').select('hook_secret').eq('id', 1).single()
      if (!cfg || hook !== cfg.hook_secret) return json({ error: 'unauthorized' }, 401)
      if (body.wake) return json({ ok: true, sent: await wake(String(body.wake)) })
      if (body.tidy) return json({ ok: true, removed: await tidy() })
      if (Array.isArray(body.wake_chat)) return json({ ok: true, sent: await wake(body.wake_chat.map(String), 'chat') })
      return json({ ok: true })
    }
    if (typeof body.key === 'string' && body.key.length === 64) return await latest(body.key, body.w, body.today)
    return json({ error: 'bad request' }, 400)
  } catch (e) {
    console.error('zt-drop', String((e as Error).message).slice(0, 300))
    return json({ error: 'failed' }, 500)
  }
})
