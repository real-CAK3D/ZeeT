// ZeeTBot: keeps ZeeT gamer cards live from Discord, hands out ZeeT Chat roles.
//   node --env-file=.env bot.mjs     (runs as the zeetbot systemd service on garden-a1)
import { Client, GatewayIntentBits, ActivityType, Events, MessageFlags } from 'discord.js'
import { ROLES, PLATFORMS, PINGS } from './layout.mjs'

const { DISCORD_TOKEN, GUILD_ID, SUPABASE_URL, SUPABASE_ANON_KEY, ZEETBOT_KEY } = process.env
for (const [k, v] of Object.entries({ DISCORD_TOKEN, GUILD_ID, SUPABASE_URL, SUPABASE_ANON_KEY, ZEETBOT_KEY }))
  if (!v) throw new Error('Missing ' + k + ' in .env')

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildPresences] })

// ---------- ZeeT database (two narrow functions, bot key only) ----------
async function rpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: ZEETBOT_KEY, ...args })
  })
  if (!r.ok) throw new Error(`${fn} ${r.status} ${(await r.text()).slice(0, 200)}`)
  return r.json()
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
  setInterval(flush, 5000)
  setInterval(heartbeat, 60000)
  setInterval(syncLinked, 2 * 60000)
})

client.on(Events.PresenceUpdate, (_old, now) => {
  if (now.guild?.id !== GUILD_ID || !linked.has(now.userId)) return
  queue.set(now.userId, toRow(now.userId, now))
})

client.on(Events.GuildMemberAdd, async (m) => {
  if (m.guild.id !== GUILD_ID || !linked.has(m.id)) return
  const gang = role('gang')
  if (gang) await m.roles.add(gang, 'Linked on ZeeT').catch(() => {})
  queue.set(m.id, toRow(m.id, m.presence))
})

// ---------- wsg buttons ----------
client.on(Events.InteractionCreate, async (i) => {
  if (!i.inGuild() || i.guildId !== GUILD_ID) return
  const reply = (content) => i.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {})
  const member = await guild.members.fetch(i.user.id).catch(() => null)
  if (!member) return reply("We're cooked. Try again?")
  try {
    if (i.isButton() && i.customId === 'zt:lockin') {
      const r = role('lockedin')
      if (member.roles.cache.has(r.id)) return reply("You're already locked in. Bet.")
      await member.roles.add(r, 'Locked in')
      return reply('Locked in ✅ The Hang and Game Night are open now. Pick what you play on to get your squad channel.')
    }
    if (i.isStringSelectMenu() && (i.customId === 'zt:plat' || i.customId === 'zt:pings')) {
      if (!member.roles.cache.has(role('lockedin').id)) return reply('Hit **Lock in** first (after reading the rules).')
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

process.on('unhandledRejection', (e) => log('! unhandled', e?.message || e))
client.login(DISCORD_TOKEN)
