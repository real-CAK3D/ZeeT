// zt-push: called by pg_net (trigger on zt_push_out) with the shared hook secret.
// Sends one queued notification to every subscribed device of that person.
// On first run it creates the VAPID key pair and stores it in zt_push_keys (service role only).
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

Deno.serve(async (req) => {
  const { data: cfg } = await sb.from('zt_push_keys').select('*').eq('id', 1).single()
  if (!cfg || !req.headers.get('x-hook-secret') || req.headers.get('x-hook-secret') !== cfg.hook_secret) {
    return new Response('unauthorized', { status: 401 })
  }
  let { vapid_public, vapid_private } = cfg
  if (!vapid_public || !vapid_private) {
    const k = webpush.generateVAPIDKeys()
    vapid_public = k.publicKey
    vapid_private = k.privateKey
    await sb.from('zt_push_keys').update({ vapid_public, vapid_private }).eq('id', 1)
  }
  const body = await req.json().catch(() => ({}))
  if (!body.id) return Response.json({ ok: true, ready: true })

  webpush.setVapidDetails('https://zeetchat.vercel.app', vapid_public, vapid_private)
  const { data: row } = await sb.from('zt_push_out').select('*').eq('id', body.id).maybeSingle()
  if (!row) return Response.json({ ok: true, gone: true })
  // which switch covers it: room chat has its own; gang requests ride with messages
  const col = row.kind === 'call' ? 'calls' : row.kind === 'event' ? 'events' : row.kind === 'room' ? 'rooms' : 'dms'
  const { data: subs } = await sb.from('zt_push_subs').select('*').eq('user_id', row.to_id).eq(col, true)
  const payload = JSON.stringify({ title: row.title, body: row.body, tag: row.tag, url: row.url, kind: row.kind })
  let sent = 0
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        TTL: row.kind === 'call' ? 60 : row.kind === 'event' ? 900 : row.kind === 'room' ? 3600 : 6 * 3600,
        urgency: row.kind === 'room' ? 'normal' : 'high'
      })
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await sb.from('zt_push_subs').delete().eq('endpoint', s.endpoint)
      else console.error('push failed', code, String((e as Error).message).slice(0, 200))
    }
  }
  await sb.from('zt_push_out').delete().eq('id', row.id)
  return Response.json({ ok: true, sent })
})
