// Builds the ZeeT Chat server from layout.mjs. Safe to run again: it finds things by name,
// creates what's missing and fixes permissions. It never deletes channels, roles or messages.
//   node --env-file=.env setup.mjs
import { REST, Routes } from 'discord.js'
import { ROLES, CATEGORIES, RULES, PLATFORMS, PINGS, P } from './layout.mjs'
const CHAT_EVERYONE = P.VIEW | P.SEND | P.HISTORY | P.REACT | P.EMBED | P.ATTACH | P.EXT_EMOJI

const { DISCORD_TOKEN, GUILD_ID } = process.env
if (!DISCORD_TOKEN || !GUILD_ID) throw new Error('Set DISCORD_TOKEN and GUILD_ID in .env')
const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN)
const G = GUILD_ID
const log = (...a) => console.log('·', ...a)

const me = await rest.get(Routes.user())
const guild = await rest.get(Routes.guild(G))
let roles = await rest.get(Routes.guildRoles(G))
let channels = await rest.get(Routes.guildChannels(G))
log(`bot ${me.username} in "${guild.name}"`)

// ---------- roles ----------
const roleId = {}
for (const [key, r] of Object.entries(ROLES)) {
  const body = { name: r.name, color: r.color, hoist: !!r.hoist, mentionable: false, permissions: String(r.perms) }
  const have = roles.find((x) => x.name === r.name)
  if (!have) {
    const made = await rest.post(Routes.guildRoles(G), { body })
    roleId[key] = made.id
    log('made role', r.name)
  } else {
    roleId[key] = have.id
    if (have.permissions !== body.permissions || have.color !== body.color || have.hoist !== body.hoist)
      await rest.patch(Routes.guildRole(G, have.id), { body })
  }
}
// order them under the bot's own role
roles = await rest.get(Routes.guildRoles(G))
const botMember = await rest.get(Routes.guildMember(G, me.id))
// new roles all land at position 1, tied with the bot's role, so the bot couldn't hand them
// out. Put the bot's role on top and ours right under it, in layout order.
const botRole = roles.find((x) => x.managed && x.tags?.bot_id === me.id) || roles.find((x) => botMember.roles.includes(x.id))
const ours = Object.keys(ROLES).map((k) => roleId[k])
const others = roles.filter((x) => x.id !== G && x.id !== botRole.id && !ours.includes(x.id)).sort((a, b) => a.position - b.position)
const order = [...others, ...[...ours].reverse().map((id) => ({ id })), botRole] // bottom → top
try {
  await rest.patch(Routes.guildRoles(G), { body: order.map((x, i) => ({ id: x.id, position: i + 1 })) })
  log('sorted roles')
} catch (e) {
  console.warn('! Could not sort roles (' + e.message + '). In Server Settings → Roles, drag ZeeT Bot to the top, then run setup again.')
}

// ---------- channels ----------
const ow = (list) => {
  const m = new Map()
  for (const e of list) m.set(e.who, e)
  return [...m.values()].map((e) => ({
    id: e.who === 'everyone' ? G : e.who === 'bot' ? me.id : roleId[e.who],
    type: e.who === 'bot' ? 1 : 0,
    allow: String(e.allow || 0n),
    deny: String(e.deny || 0n)
  }))
}
const chanId = {}
for (const cat of CATEGORIES) {
  const catOw = ow(cat.perms)
  let c = channels.find((x) => x.type === 4 && x.name === cat.name)
  if (!c) { c = await rest.post(Routes.guildChannels(G), { body: { name: cat.name, type: 4, permission_overwrites: catOw } }); log('made category', cat.name) }
  else await rest.patch(Routes.channel(c.id), { body: { permission_overwrites: catOw } })
  chanId[cat.key] = c.id
  for (const ch of cat.channels) {
    const type = ch.voice ? 2 : ch.forum ? 15 : 0
    // a channel's own rules replace the category's for the same role; a full list (with
    // @everyone) replaces the category's completely (platform channels)
    const own = ch.chat ? [...(ch.perms || []), { who: 'everyone', allow: CHAT_EVERYONE }] : ch.perms || []
    const perms = own.some((e) => e.who === 'everyone') && ch.perms?.some((e) => e.who === 'everyone') ? ow(own) : ow([...cat.perms, ...own])
    const body = { name: ch.name, type, parent_id: c.id, permission_overwrites: perms, ...(ch.topic && !ch.voice ? { topic: ch.topic } : {}) }
    let x = channels.find((y) => y.type === type && (y.name === ch.name || (ch.was && y.name === ch.was)))
    if (!x && ch.forum) Object.assign(body, { available_tags: ch.tags.map(([name, emoji_name]) => ({ name, emoji_name })), default_reaction_emoji: { emoji_name: '👍' }, default_sort_order: 0 })
    if (!x) { x = await rest.post(Routes.guildChannels(G), { body }); log('made channel', ch.name) }
    else { const { type: _t, ...upd } = body; await rest.patch(Routes.channel(x.id), { body: upd }) }
    chanId[ch.key] = x.id
  }
}
channels = await rest.get(Routes.guildChannels(G))
// keep each category's channels in layout order
await rest.patch(Routes.guildChannels(G), { body: [
  ...CATEGORIES.map((cat, i) => ({ id: chanId[cat.key], position: i })),
  ...CATEGORIES.flatMap((cat) => cat.channels.map((ch, i) => ({ id: chanId[ch.key], position: i })))] })
// one intro message in channels that have one
for (const ch of CATEGORIES.flatMap((c) => c.channels).filter((c) => c.intro)) {
  const msgs = await rest.get(Routes.channelMessages(chanId[ch.key]), { query: new URLSearchParams({ limit: '20' }) })
  const body = { embeds: [{ color: 0xa970ff, ...ch.intro }] }
  const old = msgs.find((m) => m.author.id === me.id && m.embeds?.[0]?.title === ch.intro.title)
  if (old) await rest.patch(Routes.channelMessage(chanId[ch.key], old.id), { body })
  else { await rest.post(Routes.channelMessages(chanId[ch.key]), { body }); log('intro', ch.name) }
}

// ---------- server safety settings ----------
await rest.patch(Routes.guild(G), {
  body: {
    verification_level: 2,          // Medium: account older than 5 minutes
    explicit_content_filter: 2,     // scan images from everyone
    default_message_notifications: 1, // only @mentions
    system_channel_id: chanId.welcome // Discord's own "X just pulled up" join messages
  }
})
log('safety settings on')

// ---------- AutoMod ----------
const rules = await rest.get(Routes.guildAutoModerationRules(G))
const alert = { type: 2, metadata: { channel_id: chanId.modlog } }
const block = (msg) => ({ type: 1, metadata: { custom_message: msg } })
const automod = [
  { name: 'Keep it clean', trigger_type: 4, trigger_metadata: { presets: [1, 2, 3] },
    actions: [block('Blocked: keep ZeeT Chat kid-safe.'), alert] },
  { name: 'No spam', trigger_type: 3, actions: [block('Blocked: that looks like spam.'), alert] },
  { name: 'No mass pings', trigger_type: 5, trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true },
    actions: [block('Blocked: too many pings.'), alert] },
  { name: 'No invites or phone numbers', trigger_type: 1,
    trigger_metadata: { keyword_filter: ['discord.gg/*', 'discord.com/invite/*', 'discordapp.com/invite/*'], regex_patterns: ['\\b\\d{3}[-. ]\\d{3}[-. ]\\d{4}\\b'] },
    exempt_roles: [roleId.mod],
    actions: [block('Blocked: no server invites or phone numbers here.'), alert] }
]
for (const r of automod) {
  const body = { event_type: 1, enabled: true, exempt_roles: [], ...r }
  const have = rules.find((x) => x.name === r.name)
  try {
    if (!have) { await rest.post(Routes.guildAutoModerationRules(G), { body }); log('AutoMod', r.name) }
    else { const { trigger_type: _t, ...upd } = body; await rest.patch(Routes.guildAutoModerationRule(G, have.id), { body: upd }) }
  } catch (e) { console.warn('! AutoMod', r.name, e.message) }
}

// ---------- starter messages (only once) ----------
const posted = async (chan, marker) => (await rest.get(Routes.channelMessages(chan), { query: new URLSearchParams({ limit: '50' }) }))
  .some((m) => m.author.id === me.id && (m.content.includes(marker) || m.embeds?.some((e) => e.footer?.text === marker)))

{ // one rules message, kept up to date
  const msgs = await rest.get(Routes.channelMessages(chanId.rules), { query: new URLSearchParams({ limit: '50' }) })
  const old = msgs.find((m) => m.author.id === me.id && m.content.startsWith('**ZeeT Chat rules**'))
  if (old) { if (old.content !== RULES) await rest.patch(Routes.channelMessage(chanId.rules, old.id), { body: { content: RULES } }) }
  else { await rest.post(Routes.channelMessages(chanId.rules), { body: { content: RULES } }); log('posted rules') }
}

const opt = (key, label, emoji) => ({ label, value: key, emoji: { name: emoji } })
const welcome = {
  embeds: [{
    title: 'Wsg, welcome to ZeeT Chat 💜',
    color: 0xa970ff,
    description: [
      'The hangout for the **ZeeT** gang.',
      '',
      `**1.** Read <#${chanId.rules}>`,
      '**2.** Open **Channels & Roles** (top of the channel list) and pick what you\'re into: 💬 Yapper opens The Hang, 🎮 Gamer opens Game Night',
      '**3.** Pick what you play on (below) to get your squad channel',
      '**4.** On ZeeT? Tap **Connect Discord** in ZeeT → Settings → Gamer cards. You get the 💜 ZeeT Gang role and your game shows live on your gamer card, even with ZeeT closed.'
    ].join('\n'),
  }],
  components: [
    { type: 1, components: [{ type: 2, style: 5, url: 'https://zeetchat.vercel.app', label: 'Open ZeeT' }] },
    { type: 1, components: [{ type: 3, custom_id: 'zt:plat', placeholder: 'What do you play on?', min_values: 0, max_values: PLATFORMS.length,
      options: [opt('ps', 'PlayStation', '🟦'), opt('xbox', 'Xbox', '🟩'), opt('pc', 'PC', '🖥️'), opt('switch', 'Switch', '🟥'), opt('mobile', 'Mobile', '📱')] }] },
    { type: 1, components: [{ type: 3, custom_id: 'zt:pings', placeholder: 'Pings (optional)', min_values: 0, max_values: PINGS.length,
      options: [opt('pingdrops', 'ZeeT drops & news', '📢'), opt('pinggame', 'Game night', '🎮')] }] }
  ]
}
// About ZeeT (one message, kept up to date)
{
  const about = {
    embeds: [{
      title: 'What is ZeeT? 💜',
      color: 0xa970ff,
      url: 'https://zeetchat.vercel.app',
      description: [
        '**ZeeT** is a free hangout app for you and your gang. It works in your browser and installs like an app on your phone.',
        '',
        '💬 **Rooms & chats**: voice, video and text with your gang',
        '🤖 **Your own bot**: a 3D Bot Room you decorate, with pets and a TV',
        '🎮 **Gamer card**: your level, badges and what you\'re playing live (Connect Discord)',
        '📈 **Stonks**: a pretend stock market with ZeeTCoin (not real money)',
        '✨ **Aura, glow ups, side quests and drip** to show off',
        '',
        '**Get it:** https://zeetchat.vercel.app',
        'Then tap **Connect Discord** in Settings → Gamer cards to get the 💜 ZeeT Gang role here.'
      ].join('\n'),
      footer: { text: 'ZeeT is made for 13+ on Discord. Be kind.' }
    }],
    components: [{ type: 1, components: [{ type: 2, style: 5, url: 'https://zeetchat.vercel.app', label: 'Open ZeeT' }] }]
  }
  const msgs = await rest.get(Routes.channelMessages(chanId.about), { query: new URLSearchParams({ limit: '20' }) })
  const old = msgs.find((m) => m.author.id === me.id && m.embeds?.[0]?.title === about.embeds[0].title)
  if (old) await rest.patch(Routes.channelMessage(chanId.about, old.id), { body: about })
  else { await rest.post(Routes.channelMessages(chanId.about), { body: about }); log('posted about') }
}

// one welcome message, kept up to date (found by its title)
const old = (await rest.get(Routes.channelMessages(chanId.wsg), { query: new URLSearchParams({ limit: '50' }) }))
  .find((m) => m.author.id === me.id && m.embeds?.[0]?.title === welcome.embeds[0].title)
if (old) await rest.patch(Routes.channelMessage(chanId.wsg, old.id), { body: welcome })
else { await rest.post(Routes.channelMessages(chanId.wsg), { body: welcome }); log('posted welcome') }

// ---------- owner role + invite ----------
for (const k of ['owner', 'admin']) await rest.put(Routes.guildMemberRole(G, guild.owner_id, roleId[k])).catch((e) => console.warn('! owner role', e.message))
const invites = await rest.get(Routes.guildInvites(G)).catch(() => [])
let inv = invites.find((i) => i.inviter?.id === me.id && i.max_age === 0 && i.channel?.id === chanId.wsg)
if (!inv) inv = await rest.post(Routes.channelInvites(chanId.wsg), { body: { max_age: 0, max_uses: 0, unique: true } })
log('invite: https://discord.gg/' + inv.code)
log('done ✔')
void P
