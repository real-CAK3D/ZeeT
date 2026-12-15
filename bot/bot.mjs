// ZeeTBot: keeps ZeeT gamer cards live from Discord, hands out ZeeT Chat roles.
//   node --env-file=.env bot.mjs     (runs as the zeetbot systemd service on garden-a1)
import { Client, GatewayIntentBits, ActivityType, Events, MessageFlags } from 'discord.js'
import { ROLES, PLATFORMS, PINGS, CATEGORIES } from './layout.mjs'
import { setupLive } from './live.mjs'
import { setupStreams } from './streams.mjs'
import { setupFun } from './fun.mjs'

const { DISCORD_TOKEN, GUILD_ID, SUPABASE_URL, SUPABASE_ANON_KEY, ZEETBOT_KEY } = process.env
for (const [k, v] of Object.entries({ DISCORD_TOKEN, GUILD_ID, SUPABASE_URL, SUPABASE_ANON_KEY, ZEETBOT_KEY }))
  if (!v) throw new Error('Missing ' + k + ' in .env')

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildPresences, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildScheduledEvents, GatewayIntentBits.GuildInvites] })

// ---------- ZeeT database (two narrow functions, bot key only) ----------
async function rpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: ZEETBOT_KEY, ...args })
  })
  if (!r.ok) throw new Error(`${fn} ${r.status} ${(await r.text()).slice(0, 200)}`)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

// ---------- presence → ZeeT shapes (same as the app's Discord check) ----------
const PLATFORM = { xbox: 'Xbox', ps4: 'PlayStation', ps5: 'PlayStation', desktop: 'PC', samsung: 'Mobile', ios: 'Mobile', android: 'Mobile', embedded: 'PC' }
function toRow(id, presence) {
  const online = !!presence && presence.status !== 'offline'
  const acts = online ? presence.activities || [] : []
  const g = acts.find((a) => a.type === ActivityType.Playing)
  const st = acts.find((a) => a.type === ActivityType.Streaming)
  const sp = acts.find((a) => a.type === ActivityType.Listening && a.name === 'Spotify')
  const row = { id, online, game: null, streaming: null, listening: null }
  if (g) {
    const detail = [g.details, g.state].filter((x) => typeof x === 'string' && x).join(' · ').slice(0, 80)
    row.game = { title: g.name, platform: PLATFORM[g.platform || 'desktop'] || 'PC', ...(detail ? { detail } : {}),
      ...(g.timestamps?.start ? { at: g.timestamps.start.getTime() } : {}), ...(g.applicationId ? { app: g.applicationId } : {}) }
  }
  if (st) {
    const url = typeof st.url === 'string' && st.url.startsWith('https://') ? st.url : undefined
    row.streaming = { title: st.details || st.state || 'Live now', platform: /youtube/i.test(url || st.name) ? 'YouTube' : /twitch/i.test(url || st.name) ? 'Twitch' : st.name || 'Live', ...(url ? { url } : {}) }
  }
  if (sp?.details) {
    const art = sp.assets?.largeImage?.startsWith('spotify:') ? 'https://i.scdn.co/image/' + sp.assets.largeImage.slice(8) : undefined
    row.listening = { track: sp.details, artist: (sp.state || '').replace(/;/g, ','), ...(art ? { art } : {}),
      ...(sp.syncId ? { url: 'https://open.spotify.com/track/' + sp.syncId } : {}) }
  }
  return row
}

let guild, linked = new Set()
const role = (key) => guild.roles.cache.find((r) => r.name === ROLES[key].name)
const CHAN = Object.fromEntries(CATEGORIES.flatMap((c) => c.channels.map((ch) => [ch.key, ch.name])))
const chan = (key) => guild.channels.cache.find((c) => c.name === CHAN[key])

// ---------- changelog + updates: mirrors ZeeT's What's new (zt_updates) ----------
const KIND = { new: '✨', better: '⚡', fix: '🔧' }
const updateEmbed = (u) => ({
  title: `v${u.version} · ${u.title}`.slice(0, 250),
  color: 0xa970ff,
  description: (u.items || []).map((i) => `${KIND[i.k] || '•'} ${i.t}`).join('\n').slice(0, 4000) || '—',
  timestamp: u.published_at || undefined
})
async function syncUpdates() {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/zt_updates?select=version,title,items,published_at&order=id.asc`, { headers: { apikey: SUPABASE_ANON_KEY } })
    if (!r.ok) return log('! updates', r.status)
    const all = await r.json()
    const log_ = chan('changelog'), news = chan('drops')
    if (log_) {
      const have = new Set()
      let before
      for (let i = 0; i < 5; i++) {
        const batch = await log_.messages.fetch({ limit: 100, ...(before ? { before } : {}) })
        batch.forEach((m) => m.author.id === client.user.id && m.embeds[0]?.title && have.add(m.embeds[0].title))
        if (batch.size < 100) break
        before = batch.last().id
      }
      for (const u of all) {
        const e = updateEmbed(u)
        if (!have.has(e.title)) await log_.send({ embeds: [e] })
      }
    }
    // updates: announce versions newer than the last one we announced (just the newest the first time)
    if (news && all.length) {
      const recent = await news.messages.fetch({ limit: 30 })
      const done = new Set(recent.filter((m) => m.author.id === client.user.id).map((m) => m.embeds[0]?.title).filter(Boolean))
      const lastIdx = Math.max(-1, ...all.map((u, i) => (done.has(updateEmbed(u).title) ? i : -1)))
      const todo = lastIdx < 0 ? all.slice(-1) : all.slice(lastIdx + 1)
      const ping = role('pingdrops')
      for (const u of todo)
        await news.send({ content: `${ping ? `<@&${ping.id}> ` : ''}ZeeT **v${u.version}** just dropped 🔥 https://zeetchat.vercel.app`, embeds: [updateEmbed(u)], allowedMentions: { roles: ping ? [ping.id] : [] } })
    }
  } catch (e) { log('! updates', e.message) }
}
const queue = new Map()

async function flush() {
  if (!queue.size) return
  const rows = [...queue.values()]
  queue.clear()
  try { const n = await rpc('zt_bot_presence', { p_rows: rows }); if (n) log('updated', n, 'card(s)') }
  catch (e) { log('! presence', e.message) }
}
// every minute: everyone linked + online, so ZeeT knows they're still live
function heartbeat() {
  for (const id of linked) {
    const m = guild.members.cache.get(id)
    if (m?.presence && m.presence.status !== 'offline') queue.set(id, toRow(id, m.presence))
  }
}

// ---------- 💜 ZeeT Gang role: Discord ID typed into ZeeT settings ----------
async function syncLinked() {
  try { linked = new Set(await rpc('zt_bot_linked', {})) } catch (e) { return log('! linked', e.message) }
  const gang = role('gang')
  if (!gang) return
  for (const m of guild.members.cache.values()) {
    if (m.user.bot) continue
    const should = linked.has(m.id)
    if (should && !m.roles.cache.has(gang.id)) await m.roles.add(gang, 'Linked on ZeeT').then(() => log('gang +', m.user.username)).catch(() => {})
    if (!should && m.roles.cache.has(gang.id)) await m.roles.remove(gang, 'Not linked on ZeeT any more').catch(() => {})
  }
}

client.once(Events.ClientReady, async () => {
  guild = await client.guilds.fetch(GUILD_ID)
  await guild.roles.fetch()
  await guild.members.fetch({ withPresences: true })
  log(`ready as ${client.user.tag}: ${guild.name}, ${guild.memberCount} members`)
  await syncLinked()
  for (const id of linked) { const m = guild.members.cache.get(id); if (m) queue.set(id, toRow(id, m.presence)) }
  await flush()
  syncUpdates()
  setInterval(syncUpdates, 15 * 60000)
  setInterval(flush, 5000)
  setInterval(heartbeat, 60000)
  setInterval(syncLinked, 2 * 60000)
  await startFun()
  await startLive()
  startStreams()
  // rotating status under the bot's name (points people at the app)
  const STATUS = ['💜 zeetchat.vercel.app', '🎮 Link ZeeT: /link', '📅 Game Night Fridays in the app', '🧪 Android beta: /beta', '✨ Weekly games: /checkin']
  let s = 0
  const setStatus = () => client.user.setPresence({ activities: [{ type: ActivityType.Custom, name: 'status', state: STATUS[s++ % STATUS.length] }], status: 'online' })
  setStatus()
  setInterval(setStatus, 5 * 60000)
})

client.on(Events.PresenceUpdate, (_old, now) => {
  if (now.guild?.id !== GUILD_ID || !linked.has(now.userId)) return
  queue.set(now.userId, toRow(now.userId, now))
})

client.on(Events.GuildMemberAdd, async (m) => {
  if (m.guild.id !== GUILD_ID) return
  // welcome card: everyone who joins shows up in the welcome channel
  const w = chan('welcome')
  if (w && !m.user.bot) await w.send({
    content: `Wsg <@${m.id}>! 🎉`,
    embeds: [{ color: 0xa970ff, description: `**${m.displayName}** just pulled up. You're member **#${m.guild.memberCount}** of ZeeT Chat.\nRead <#${chan('rules')?.id}>, then pick what you're into in **Channels & Roles**.`, thumbnail: { url: m.user.displayAvatarURL({ size: 128 }) } }],
    allowedMentions: { users: [m.id] }
  }).catch((e) => log('! welcome', e.message))
  if (!linked.has(m.id)) return
  const gang = role('gang')
  if (gang) await m.roles.add(gang, 'Linked on ZeeT').catch(() => {})
  queue.set(m.id, toRow(m.id, m.presence))
})

// ---------- AI: ask ZeeT Bot (free local model on this VM through Ollama) ----------
// Llama 3.2 3B answers; Llama Guard 3 1B checks the question and the answer. Kid-safe, short, one at a time.
const OLLAMA = process.env.OLLAMA_URL || 'http://127.0.0.1:11434'
const AI_MODEL = process.env.AI_MODEL || 'llama3.2:3b'
const GUARD_MODEL = process.env.GUARD_MODEL || 'llama-guard3:1b'
const SYSTEM = [
  'You are ZeeT Bot, the friendly bot of ZeeT, a free hangout app for friends (zeetchat.vercel.app), chatting in the ZeeT Chat Discord server.',
  'Many users are teens or kids. Always be kind, safe and age-appropriate. Never produce sexual, violent, hateful, scary or dangerous content, and never give medical, legal or money advice beyond "ask a trusted adult".',
  'Never ask for or repeat personal info (real names, addresses, phone numbers, schools, passwords). If someone shares it, tell them to delete it.',
  'Talk like a chill Gen Z friend with light slang (bet, no cap, lowkey, fr), but stay clear. Keep answers short: under 120 words unless asked for more.',
  'You are an AI and can be wrong; say so when unsure. Do not pretend to be a human or a staff member.',
  'ZeeT has rooms (voice, video, text), a 3D Bot Room with pets, gamer cards with live now playing (Connect Discord in Settings), Stonks (a pretend stock market with ZeeTCoin, not real money), Aura points, glow ups, side quests and drip.'
].join(' ')
const history = new Map() // userId -> last few turns
const lastAsk = new Map()
let aiBusy = Promise.resolve()

async function ollama(model, messages, opts = {}) {
  const r = await fetch(OLLAMA + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: false, keep_alive: '30m', options: { temperature: 0.7, num_predict: 300, ...opts } }),
    signal: AbortSignal.timeout(120000)
  })
  if (!r.ok) throw new Error('ollama ' + r.status)
  return (await r.json()).message?.content?.trim() || ''
}
const safe = async (messages) => /^\s*safe/i.test(await ollama(GUARD_MODEL, messages, { temperature: 0, num_predict: 10 }))

async function askAI(msg, question) {
  const uid = msg.author.id
  const turns = history.get(uid) || []
  if (!(await safe([{ role: 'user', content: question }]))) return "I can't help with that one. Keep it kid-safe 🙏"
  let answer = await ollama(AI_MODEL, [{ role: 'system', content: SYSTEM }, ...turns, { role: 'user', content: question }])
  answer = answer.replace(/@(everyone|here)/g, '@\u200b$1').slice(0, 1800)
  if (!answer || !(await safe([{ role: 'user', content: question }, { role: 'assistant', content: answer }]))) return "I'll pass on that one. Ask me something else?"
  history.set(uid, [...turns, { role: 'user', content: question }, { role: 'assistant', content: answer }].slice(-6))
  return answer
}

client.on(Events.MessageCreate, async (msg) => {
  if (msg.author.bot || msg.guildId !== GUILD_ID) return
  const inAsk = msg.channel.name === CHAN.ask && !msg.interaction
  const mentioned = msg.mentions.users.has(client.user.id)
  if (!inAsk && !mentioned) return
  const question = msg.content.replace(/<@!?\d+>/g, '').trim().slice(0, 600)
  if (!question) return
  const wait = 20000 - (Date.now() - (lastAsk.get(msg.author.id) || 0))
  if (wait > 0) return msg.reply({ content: `Chill for ${Math.ceil(wait / 1000)}s, then ask again.`, allowedMentions: { repliedUser: false } }).catch(() => {})
  lastAsk.set(msg.author.id, Date.now())
  const job = aiBusy.then(async () => {
    await msg.channel.sendTyping().catch(() => {})
    const typing = setInterval(() => msg.channel.sendTyping().catch(() => {}), 8000)
    try {
      const answer = await askAI(msg, question)
      await msg.reply({ content: answer, allowedMentions: { parse: [], repliedUser: true } })
    } catch (e) {
      log('! ai', e.message)
      await msg.reply({ content: "My brain's offline rn. Try again in a bit.", allowedMentions: { repliedUser: false } }).catch(() => {})
    } finally { clearInterval(typing) }
  })
  aiBusy = job.catch(() => {})
})

// ---------- wsg buttons ----------
client.on(Events.InteractionCreate, async (i) => {
  if (!i.inGuild() || i.guildId !== GUILD_ID) return
  const reply = (content) => i.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {})
  const member = await guild.members.fetch(i.user.id).catch(() => null)
  if (!member) return reply("We're cooked. Try again?")
  try {
    // the old Lock in button (before onboarding): everything's open now
    if (i.isButton() && i.customId === 'zt:lockin') return reply("You're in. The Hang and Game Night are open to everyone now.")
    if (i.isStringSelectMenu() && (i.customId === 'zt:plat' || i.customId === 'zt:pings')) {
      const keys = i.customId === 'zt:plat' ? PLATFORMS : PINGS
      const want = new Set(i.values)
      for (const k of keys) {
        const r = role(k)
        if (!r) continue
        if (want.has(k) && !member.roles.cache.has(r.id)) await member.roles.add(r)
        if (!want.has(k) && member.roles.cache.has(r.id)) await member.roles.remove(r)
      }
      return reply(want.size ? 'Bet, saved.' : 'Cleared.')
    }
  } catch (e) {
    log('! interaction', e.message)
    return reply("We're cooked. Try again?")
  }
})

const startStreams = setupStreams({ rpc, log })
const startLive = setupLive({ client, getGuild: () => guild, rpc, chan, log })
const startFun = setupFun({ client, getGuild: () => guild, rpc, chan, role, log, askAI, GUILD_ID })

process.on('unhandledRejection', (e) => log('! unhandled', e?.message || e))
client.login(DISCORD_TOKEN)
