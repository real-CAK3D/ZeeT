// zt-bot: runs ZeeTScript (ZTS) for bots, on the server, so a bot's reply can't be faked.
//   { action: 'submit' }                               check my drafts and send them to a creator
//   { action: 'run', room, owner, kind, name, args, extra, log, tz }
//      kind: command | button | menu | ask | join | message
// engine.ts is a copy of src/lib/zts/engine.ts (tests check they match).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { run, checkFile, describe, triggered, fileName, fileKind, type ZtsFile, type ZtsPerson } from './engine.ts'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })
const no = (reason: string) => json({ ok: false, reason })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')

async function submit(uid: string) {
  const { data: rows } = await sb.from('zt_bot_code').select('path, body').eq('owner_id', uid)
  const files = (rows || []) as ZtsFile[]
  if (!files.some((f) => fileKind(f.path) === 'commands' || f.path.startsWith('events/'))) return no('Add a command (commands/hi.zts) or an event first')
  const problems: { path: string; errors: string[] }[] = []
  for (const f of files) {
    const e = checkFile(f.path, f.body)
    if (e.length) problems.push({ path: f.path, errors: e.slice(0, 5) })
  }
  const d = describe(files)
  const seen = new Map<string, string>()
  for (const c of d.commands) for (const n of [c.name, ...c.aliases]) {
    if (seen.has(n)) problems.push({ path: 'commands/' + c.name + '.zts', errors: [`/${n} is also used by /${seen.get(n)}`] })
    else seen.set(n, c.name)
  }
  if (problems.length) return json({ ok: false, reason: 'Fix these first', problems })
  const manifest = { ...d, files: files.length, v: 1 }
  await sb.from('zt_bot_releases').update({ status: 'old' }).eq('owner_id', uid).eq('status', 'pending')
  const { data, error } = await sb.from('zt_bot_releases').insert({ owner_id: uid, files, manifest }).select('id').single()
  if (error) return no('Could not send it')
  return json({ ok: true, id: data.id, manifest })
}

async function runBot(uid: string, b: Record<string, unknown>) {
  const room = str(b.room, 40), owner = str(b.owner, 40), kind = str(b.kind, 10)
  if (!UUID.test(room) || !UUID.test(owner)) return no('Bad room or bot')
  if (!['command', 'button', 'menu', 'ask', 'join', 'message'].includes(kind)) return no('Bad kind')
  const { data: c, error } = await sb.rpc('zt_zts_ctx', { p_room: room, p_owner: owner, p_user: uid })
  if (error || !c) return no('Bot server hiccup')
  if (!c.rank) return no("You're not in this room")
  if (!c.in_room) return no("That bot isn't in this room")
  if (!c.files) return no("That bot has no live scripts")
  const files = c.files as ZtsFile[]
  const memory = new Map<string, string>(Object.entries(c.memory || {}))
  // a review room runs the waiting version on its own pretend memory, so testing never touches the real bot
  const pre = c.sandbox ? 'sbx:' : ''
  const keyed = (o: Record<string, string>) => (pre ? Object.fromEntries(Object.entries(o).map(([k, v]) => [pre + k, v])) : o)
  const now = Date.now()
  const extra: { data?: string; picked?: string; input?: string; message?: string } = {}
  let path = ''
  const sys: Record<string, string> = {}

  // a little speed limit per person per bot
  const rk = 'rl:' + uid, minute = Math.floor(now / 60000)
  const [rm, rn] = (memory.get(rk) || '0:0').split(':').map(Number)
  const n = rm === minute ? rn + 1 : 1
  if (n > 20) return no('Whoa, slow down! Try again in a minute')
  sys[rk] = minute + ':' + n

  if (kind === 'command') {
    const name = str(b.name, 24).toLowerCase()
    const cmd = (c.manifest?.commands || []).find((x: { name: string; aliases: string[] }) => x.name === name || x.aliases.includes(name))
    if (!cmd) return no(`No /${name} on this bot`)
    path = 'commands/' + cmd.name + '.zts'
  } else if (kind === 'button' || kind === 'menu' || kind === 'ask') {
    // only buttons on a real card from this bot work, with the data that card carried
    const file = str(b.name, 24).toLowerCase()
    const log = Number(b.log)
    if (!Number.isSafeInteger(log)) return no('That card is too old')
    const { data: card } = await sb.from('zt_game_log').select('extra').eq('id', log).maybeSingle()
    const x = card?.extra as { o?: string; b?: { file: string; data: string }[]; m?: { file: string; options: string[] }; a?: { file: string } } | null
    if (!x || x.o !== owner) return no("That button isn't from this bot")
    const e = (b.extra || {}) as Record<string, unknown>
    if (kind === 'button') {
      const btn = (x.b || []).find((y) => y.file === file && y.data === str(e.data, 100))
      if (!btn) return no("That button isn't on the card")
      extra.data = btn.data
    } else if (kind === 'menu') {
      const picked = str(e.picked, 60)
      if (!x.m || x.m.file !== file || !x.m.options.includes(picked)) return no('Pick one from the menu')
      extra.picked = picked
    } else {
      if (!x.a || x.a.file !== file) return no("That form isn't on the card")
      extra.input = str(e.input, 200).trim()
      if (!extra.input) return no('Type something first')
    }
    path = 'buttons/' + file + '.zts'
  } else if (kind === 'join') {
    if (!c.manifest?.join) return json({ ok: true, silent: true })
    const jk = 'j:' + room + ':' + uid
    if (memory.has(jk)) return json({ ok: true, silent: true })
    sys[jk] = String(now)
    path = 'events/join.zts'
  } else {
    const msg = str(b.message, 500)
    if (!triggered(msg, c.manifest?.triggers || null)) return json({ ok: true, silent: true })
    const tk = 'tm:' + room
    if (now - Number(memory.get(tk) || 0) < 8000) return json({ ok: true, silent: true })
    sys[tk] = String(now)
    extra.message = msg
    path = 'events/message.zts'
  }
  if (!files.some((f) => f.path === path)) return no('That bot is missing ' + path)

  const out = run({
    me: c.me as ZtsPerson, bot: { name: c.bot?.name || 'Bot', ownerId: owner }, room: c.room, roomRank: c.rank, files,
    args: kind === 'command' ? str(b.args, 500) : '', people: c.people as ZtsPerson[], extra, memory, now,
    tzOffset: Math.max(-900, Math.min(900, Number(b.tz) || 0))
  }, path)
  if (out.error) {
    await sb.rpc('zt_zts_commit', { p_owner: owner, p_user: uid, p_set: keyed(sys), p_del: [], p_card: null, p_dm: null, p_bot: null })
    return json({ ok: false, reason: out.error, scriptError: true })
  }
  const set: Record<string, string> = { ...sys }
  for (const k of out.dirty) if (memory.has(k)) set[k] = memory.get(k)!
  const ztsExtra = {
    o: owner, b: out.buttons.length ? out.buttons : undefined, m: out.menu || undefined, a: out.ask || undefined,
    f: out.card.fields.length ? out.card.fields : undefined, c: out.card.color || undefined, t: out.card.theme || undefined, ft: out.card.footer || undefined
  }
  const pub = !out.only && !out.silent
  // only-me cards are logged too when they have buttons, so the buttons work
  const logIt = !out.silent && (pub || !!(out.buttons.length || out.menu || out.ask))
  const title = out.card.title || c.bot?.name || 'Bot'
  const { data: lid } = await sb.rpc('zt_zts_commit', {
    p_owner: owner, p_user: uid, p_set: keyed(set), p_del: out.removed.map((k: string) => pre + k), p_card: logIt ? { title, text: out.card.text, icon: out.card.icon || 'bot', extra: ztsExtra } : null,
    p_dm: out.dm[0] || null, p_bot: c.bot?.name || null
  })
  return json({
    ok: true, only: out.only, silent: out.silent, log: lid ?? undefined,
    card: { title, text: out.card.text, icon: out.card.icon || 'bot' }, zts: ztsExtra,
    bot: { name: c.bot?.name, face: c.bot?.face }, sandbox: !!c.sandbox || undefined, poll: out.poll, react: out.react, dm: out.dm.length > 0, file: fileName(path)
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return no('POST only')
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: u } = await sb.auth.getUser(token)
  const uid = u?.user?.id
  if (!uid) return json({ ok: false, reason: 'Sign in first' }, 401)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return no('Bad request') }
  try {
    if (b.action === 'submit') return await submit(uid)
    if (b.action === 'run') return await runBot(uid, b)
    return no('Unknown action')
  } catch (e) {
    console.error(e)
    return no('Bot server hiccup')
  }
})
