// ZeeT Bot extras. Discord's real job is getting people linked (verified) for rich presence;
// everything here is short and points back to the app:
//  * mini-games: one go per game every 7 days, paying a bit more Aura than one game in the app
//    (Aura only, never XP or levels; the database caps it)
//  * suggestions + bug reports sync both ways with the app
//  * server events point people into the app, and show up in the app too
//  * Play Store beta: waitlist now; /betaadmin open → first 30 fill a form and get Beta Tester
import { Events, MessageFlags, ButtonStyle, ComponentType, GuildScheduledEventEntityType, ChannelType,
  GuildScheduledEventPrivacyLevel, GuildScheduledEventStatus, TextInputStyle, ApplicationCommandOptionType as O } from 'discord.js'
import { TRIVIA, WORDS, POLLS, EIGHTBALL } from './banks.mjs'

const APP = 'https://zeetchat.vercel.app'
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const shuffle = (w) => { let s; do { s = [...w].sort(() => Math.random() - 0.5).join('') } while (s === w); return s }
const appBtn = (label = 'Play more in ZeeT') => ({ type: 1, components: [{ type: 2, style: ButtonStyle.Link, url: APP, label }] })
const ts = (iso) => `<t:${Math.floor(new Date(iso).getTime() / 1000)}:R>`

// Aura per go (weekly). The app pays 20-100 per game, so these are a bit higher to pull people back now and then
const PAY = { trivia: 150, scramble: 150, rps: 100, checkin: 120, '8ball': 25 }
const ADMIN = String(1n << 28n) // Manage Roles

export const COMMANDS = [
  { name: 'checkin', description: 'Weekly check-in: grab your Aura drop (linked ZeeT accounts)' },
  { name: 'trivia', description: 'Your weekly trivia question' },
  { name: 'scramble', description: 'Your weekly word scramble' },
  { name: 'rps', description: 'Your weekly rock paper scissors vs ZeeT Bot',
    options: [{ type: O.String, name: 'pick', description: 'Your move', required: true,
      choices: [['🪨 Rock', 'rock'], ['📄 Paper', 'paper'], ['✂️ Scissors', 'scissors']].map(([name, value]) => ({ name, value })) }] },
  { name: '8ball', description: 'Ask the magic 8-ball (once a week)', options: [{ type: O.String, name: 'question', description: 'Yes or no question', required: true, max_length: 200 }] },
  { name: 'rank', description: 'Your W\'s and when your next games unlock' },
  { name: 'leaderboard', description: 'Top 10 in ZeeT Chat' },
  { name: 'ask', description: 'Ask ZeeT Bot (kid-safe AI, can be wrong)', options: [{ type: O.String, name: 'question', description: 'What do you want to know?', required: true, max_length: 600 }] },
  { name: 'beta', description: 'Join the ZeeT Android beta (Play Store testing)' },
  { name: 'invite', description: 'Your own ZeeT Chat invite link. Bring real people, unlock rewards' },
  { name: 'link', description: 'How to link ZeeT and get the 💜 ZeeT Gang role' },
  { name: 'betaadmin', description: 'Admins: run the Play Store beta', default_member_permissions: ADMIN, options: [
    { type: O.Subcommand, name: 'open', description: 'Open beta sign-ups (first come, first served)', options: [{ type: O.Integer, name: 'spots', description: 'How many testers (default 30)', min_value: 1, max_value: 500 }] },
    { type: O.Subcommand, name: 'close', description: 'Close sign-ups (back to waitlist only)' },
    { type: O.Subcommand, name: 'give', description: 'Make someone a Beta Tester', options: [{ type: O.User, name: 'user', description: 'Who', required: true }] },
    { type: O.Subcommand, name: 'remove', description: 'Take Beta Tester away', options: [{ type: O.User, name: 'user', description: 'Who', required: true }] },
    { type: O.Subcommand, name: 'list', description: 'Testers + waitlist with the emails for Play Console (only you see it)' }] },
  { name: 'poll', description: 'Mods: post a poll in 📊 polls', default_member_permissions: String(1n << 13n),
    options: [{ type: O.String, name: 'question', description: 'The question', required: true, max_length: 280 },
      { type: O.String, name: 'options', description: 'Answers split with | (2 to 6)', required: true, max_length: 300 },
      { type: O.Integer, name: 'hours', description: 'How long it runs (default 48)', min_value: 1, max_value: 168 }] }
]

// recurring events the bot keeps on the calendar. They happen IN THE APP (time zone EVENT_TZ)
const EVENTS = [
  { name: '🎮 Game Night', day: 5, hour: 20, mins: 120, ping: 'pinggame',
    description: 'Game Night is in the ZeeT app: open Rooms, pull up with your gang and play. The event shows in the app too. zeetchat.vercel.app' },
  { name: '🧠 Trivia Night', day: 0, hour: 19, mins: 60,
    description: 'Trivia Night is in the ZeeT app: hop in a room with your gang and run the games there. zeetchat.vercel.app' }
]
const LOCATION = 'In the ZeeT app · zeetchat.vercel.app'

export function setupFun({ client, getGuild, rpc, chan, role, log, askAI, GUILD_ID }) {
  const TZ = process.env.EVENT_TZ || 'America/New_York'

  async function reward(who, kind, aura) {
    try {
      const r = await rpc('zt_bot_stat', { p_discord: who.id, p_name: who.name, p_kind: kind, p_aura: aura })
      r.note = !aura ? '' : r.aura > 0 ? ` **+${r.aura} Aura** on ZeeT.` : r.linked ? '' : ' Link ZeeT (`/link`) to get Aura for this.'
      return r
    } catch (e) { log('! reward', e.message); return { note: '' } }
  }
  // one go per game per week; null = OK, otherwise the "come back" text
  async function weekly(who, cmd) {
    const r = await rpc('zt_bot_use', { p_discord: who.id, p_name: who.name, p_cmd: cmd })
    return r.ok ? null : `You already used \`/${cmd}\` this week. Next one ${ts(r.next)}. ZeeT has way more to do rn 👇`
  }
  const after = () => '\n-# One go a week. The real fun is in the app.'

  // ---------- trivia + scramble (personal: only you answer) ----------
  async function trivia(i, me) {
    const t = pick(TRIVIA)
    const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5)
    const msg = await i.reply({
      embeds: [{ color: 0x5dade2, title: '🧠 Weekly trivia', description: `**${t.q}**\n\n20 seconds, one try.` }],
      components: [{ type: 1, components: order.map((n) => ({ type: 2, style: ButtonStyle.Secondary, custom_id: 'tv:' + n, label: t.o[n].slice(0, 80) })) }],
      withResponse: true
    }).then((r) => r.resource.message)
    const b = await msg.awaitMessageComponent({ componentType: ComponentType.Button, time: 20000, filter: (x) => x.user.id === i.user.id }).catch(() => null)
    const right = b && +b.customId.slice(3) === t.a
    const r = right ? await reward(me, 'win', PAY.trivia) : (reward(me, 'play', 0), { note: '' })
    const body = { embeds: [{ color: right ? 0x57f287 : 0x99aab5, title: '🧠 Weekly trivia', description: `**${t.q}**\nAnswer: **${t.o[t.a]}**\n\n${right ? `✅ W!${r.note}` : b ? '❌ Not this time.' : '⏰ Time ran out.'}${after()}` }], components: [appBtn()] }
    return b ? b.update(body) : i.editReply(body)
  }
  async function scramble(i, me) {
    const w = pick(WORDS)
    await i.reply({ embeds: [{ color: 0xf0b232, title: '🔤 Weekly scramble', description: `Unscramble: **\`${shuffle(w).toUpperCase()}\`**\nType it in this channel. 30 seconds!` }] })
    const got = await i.channel.awaitMessages({ max: 1, time: 30000, filter: (m) => m.author.id === i.user.id && m.content.trim().toLowerCase() === w }).then((c) => c.first())
    const r = got ? await reward(me, 'win', PAY.scramble) : (reward(me, 'play', 0), { note: '' })
    return i.editReply({ embeds: [{ color: got ? 0x57f287 : 0x99aab5, title: '🔤 Weekly scramble', description: `It was **${w}**. ${got ? `✅ W!${r.note}` : '⏰ Time!'}${after()}` }], components: [appBtn()] })
  }

  // ---------- leaderboard ----------
  async function boardEmbed() {
    const rows = await rpc('zt_bot_board', {})
    const medal = ['🥇', '🥈', '🥉']
    return {
      color: 0xf5c542, title: '🏆 ZeeT Chat leaderboard',
      description: rows.length
        ? rows.map((r, n) => `${medal[n] || `**${n + 1}.**`} <@${r.discord_id}> · **${r.ws}** W${r.ws === 1 ? '' : "'s"}`).join('\n')
        : 'Nobody on the board yet. Run your weekly `/trivia`, `/scramble` or `/rps` in 🎲 games!',
      footer: { text: 'W\'s from the weekly games. You level up in the ZeeT app, not here.' },
      timestamp: new Date().toISOString()
    }
  }
  async function syncBoard() {
    const ch = chan('board')
    if (!ch) return
    try {
      const embed = await boardEmbed()
      const mine = (await ch.messages.fetch({ limit: 10 })).find((m) => m.author.id === client.user.id)
      if (mine) await mine.edit({ embeds: [embed], allowedMentions: { parse: [] } })
      else await ch.send({ embeds: [embed], allowedMentions: { parse: [] } })
    } catch (e) { log('! board', e.message) }
  }

  // ---------- polls (one every 3 days in 📊 polls) ----------
  async function autoPoll() {
    const ch = chan('polls')
    if (!ch) return
    try {
      const recent = await ch.messages.fetch({ limit: 50 })
      const last = recent.find((m) => m.author.id === client.user.id && m.poll)
      if (last && Date.now() - last.createdTimestamp < 3 * 864e5) return
      const used = new Set(recent.filter((m) => m.poll).map((m) => m.poll.question.text))
      const p = POLLS.find((x) => !used.has(x.q)) || pick(POLLS)
      await ch.send({ poll: { question: { text: p.q }, answers: p.o.map(([text, emoji]) => ({ text, emoji })), duration: 48, allowMultiselect: false } })
      log('poll posted', p.q)
    } catch (e) { log('! poll', e.message) }
  }

  // ---------- boosters: role + thank-you + Server Booster badge in ZeeT ----------
  async function syncBoosters() {
    const g = getGuild(), r = role('booster')
    if (!g || !r) return
    const ids = []
    for (const m of g.members.cache.values()) {
      if (m.user.bot) continue
      const boosting = !!m.premiumSince
      if (boosting) ids.push(m.id)
      if (boosting && !m.roles.cache.has(r.id)) {
        await m.roles.add(r, 'Boosting ZeeT Chat').catch(() => {})
        chan('welcome')?.send({ content: `🚀 <@${m.id}> just boosted ZeeT Chat! Thank you 💖 You get the 🚀 Booster role, the booster lounge, and a **Server Booster** badge on ZeeT once you link (\`/link\`).`, allowedMentions: { users: [m.id] } }).catch(() => {})
      }
      if (!boosting && m.roles.cache.has(r.id)) await m.roles.remove(r, 'Not boosting any more').catch(() => {})
    }
    if (ids.length) rpc('zt_bot_boosters', { p_ids: ids }).then((n) => n && log('booster badges +', n)).catch((e) => log('! boosters', e.message))
  }

  // ---------- suggestions + bugs: app <-> Discord ----------
  const FORUM = { idea: 'suggest', bug: 'bugreports' }
  const IDEA_TAG = { cocoon: 'Planned', butterfly: 'Shipped' }
  const BUG_TAG = { resolved: 'Fixed', closed: 'Fixed' }
  const tagId = (forum, name) => forum.availableTags.find((t) => t.name === name)?.id
  async function syncForums() {
    try {
      const box = await rpc('zt_bot_outbox', {})
      for (const [kind, list] of [['idea', box.new_ideas], ['bug', box.new_bugs]]) {
        const forum = chan(FORUM[kind])
        if (!forum) { if (list.length) log('! forums: no channel for', kind); continue }
        for (const x of list.slice(0, 10)) {
          const title = (x.title || 'Untitled').replace(/^Bug on [^:]+: /, '').slice(0, 100)
          const tags = [tagId(forum, kind === 'idea' ? 'ZeeT app' : 'Bug'), kind === 'idea' ? tagId(forum, IDEA_TAG[x.stage]) : null].filter(Boolean)
          const t = await forum.threads.create({
            name: title, appliedTags: tags,
            message: { content: `${(x.body || '').slice(0, 1800) || '​'}\n\n-# ${kind === 'idea' ? '💡 Idea' : '🐞 Bug'} from **${x.by}** in the ZeeT app. ${kind === 'idea' ? 'Vote on it in the app too.' : 'The team is on it.'}`, allowedMentions: { parse: [] } }
          })
          await rpc('zt_bot_linked_post', { p_kind: kind, p_id: x.id, p_thread: t.id, p_state: x.stage || x.status })
          log('synced', kind, x.id)
        }
      }
      for (const c of box.changed) {
        const th = await client.channels.fetch(c.thread).catch(() => null)
        if (th) {
          const forum = th.parent
          const extra = c.kind === 'idea' ? IDEA_TAG[c.state] : BUG_TAG[c.state]
          const keep = th.appliedTags.filter((id) => !Object.values({ ...IDEA_TAG, ...BUG_TAG }).some((n) => tagId(forum, n) === id))
          const want = [...keep, extra && tagId(forum, extra)].filter(Boolean).slice(0, 5)
          await th.setAppliedTags(want).catch(() => {})
          const note = { cocoon: '🗓️ This idea is **planned**!', butterfly: '✅ This idea **shipped** in ZeeT! 🦋', nope: '🚫 Not doing this one for now.', resolved: '✅ Marked **fixed**. Thanks for reporting!', closed: '🔒 Closed.' }[c.state]
          if (note) await th.send(note).catch(() => {})
          if (['nope', 'resolved', 'closed'].includes(c.state)) await th.setArchived(true).catch(() => {})
        }
        await rpc('zt_bot_linked_post', { p_kind: c.kind, p_id: c.id, p_thread: c.thread, p_state: c.state })
      }
    } catch (e) { log('! forums', e.message) }
  }
  client.on(Events.ThreadCreate, async (th, isNew) => {
    if (!isNew || th.guildId !== GUILD_ID || th.ownerId === client.user.id) return
    const kind = th.parentId === chan('suggest')?.id ? 'idea' : th.parentId === chan('bugreports')?.id ? 'bug' : null
    if (!kind) return
    try {
      await new Promise((r) => setTimeout(r, 1500)) // the starter message lands just after the thread
      const first = await th.fetchStarterMessage().catch(() => null)
      const m = await th.guild.members.fetch(th.ownerId).catch(() => null)
      const r = await rpc('zt_bot_import', { p_kind: kind, p_discord: th.ownerId, p_name: m?.displayName || 'someone', p_title: th.name, p_body: first?.content || '', p_thread: th.id })
      if (r.ok) await th.send(kind === 'idea' ? '💡 Sent to the ZeeT app! People can vote on it there too.' : '🐞 Sent to the ZeeT team as a bug report. We\'ll update this post.')
      else if (r.why === 'unlinked') await th.send('Link ZeeT first (`/link`) so your idea shows up in the app with your name. People can still 👍 it here.')
    } catch (e) { log('! import', e.message) }
  })

  // ---------- events: kept on the calendar, happen in the app, mirrored into the app ----------
  const parts = (t) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(t).map((x) => [x.type, x.value]))
  const offset = (t) => { const p = parts(new Date(t)); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t }
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  function nextAt(day, hour) {
    for (let n = 0; n < 8; n++) {
      const p = parts(new Date(Date.now() + n * 864e5))
      const guess = Date.UTC(+p.year, +p.month - 1, +p.day, hour)
      const t = guess - offset(guess)
      if (parts(new Date(t)).weekday === DAYS[day] && t > Date.now() + 3600e3) return new Date(t)
    }
  }
  async function mirrorEvents(list) {
    const rows = [...list.values()].filter((e) => e.status === GuildScheduledEventStatus.Scheduled || e.status === GuildScheduledEventStatus.Active)
      .map((e) => ({ id: e.id, title: e.name, description: e.description || '', starts_at: e.scheduledStartAt.toISOString(), ends_at: e.scheduledEndAt?.toISOString() || '', live: e.status === GuildScheduledEventStatus.Active }))
    await rpc('zt_bot_events', { p_rows: rows }).catch((e) => log('! mirror', e.message))
  }
  async function events() {
    const g = getGuild()
    if (!g) return
    try {
      let list = await g.scheduledEvents.fetch()
      for (const e of EVENTS) {
        const mine = list.filter((x) => x.name === e.name && x.creatorId === client.user.id)
        // older voice-channel versions: replace with an "in the app" event
        for (const old of mine.values()) if (old.entityType !== GuildScheduledEventEntityType.External && old.status === GuildScheduledEventStatus.Scheduled) { await old.delete(); log('event replaced', e.name) }
        const live = mine.find((x) => x.status === GuildScheduledEventStatus.Active)
        const due = mine.find((x) => x.status === GuildScheduledEventStatus.Scheduled && x.entityType === GuildScheduledEventEntityType.External && x.scheduledStartTimestamp <= Date.now())
        if (due) {
          await due.setStatus(GuildScheduledEventStatus.Active)
          const ping = e.ping && role(e.ping)
          chan('drops')?.send({ content: `${ping ? `<@&${ping.id}> ` : ''}**${e.name}** is live in the ZeeT app! Open Rooms and pull up 🔥`, components: [appBtn('Open ZeeT')], allowedMentions: { roles: ping ? [ping.id] : [] } }).catch(() => {})
          log('event live', e.name)
        }
        if (live && Date.now() > live.scheduledStartTimestamp + e.mins * 60000) { await live.setStatus(GuildScheduledEventStatus.Completed); log('event done', e.name) }
      }
      list = await g.scheduledEvents.fetch()
      for (const e of EVENTS) {
        const has = list.some((x) => x.name === e.name && x.creatorId === client.user.id && x.entityType === GuildScheduledEventEntityType.External &&
          (x.status === GuildScheduledEventStatus.Scheduled || x.status === GuildScheduledEventStatus.Active))
        const at = !has && nextAt(e.day, e.hour)
        if (at) {
          await g.scheduledEvents.create({ name: e.name, scheduledStartTime: at, scheduledEndTime: new Date(+at + e.mins * 60000),
            privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly, entityType: GuildScheduledEventEntityType.External,
            entityMetadata: { location: LOCATION }, description: e.description })
          log('event scheduled', e.name, at.toISOString())
        }
      }
      await mirrorEvents(await g.scheduledEvents.fetch())
    } catch (e) { log('! events', e.message) }
  }
  for (const ev of [Events.GuildScheduledEventCreate, Events.GuildScheduledEventUpdate, Events.GuildScheduledEventDelete])
    client.on(ev, () => { const g = getGuild(); if (g) g.scheduledEvents.fetch().then(mirrorEvents).catch(() => {}) })

  // ---------- beta ----------
  async function betaForm(i) {
    return i.showModal({
      custom_id: 'beta:form', title: 'ZeeT Android beta',
      components: [
        { type: 1, components: [{ type: 4, custom_id: 'email', label: 'Google account email (your Play Store one)', style: TextInputStyle.Short, required: true, max_length: 254, placeholder: 'you@gmail.com' }] },
        { type: 1, components: [{ type: 4, custom_id: 'device', label: 'Your phone (brand + model)', style: TextInputStyle.Short, required: true, max_length: 120, placeholder: 'Samsung Galaxy A15' }] },
        { type: 1, components: [{ type: 4, custom_id: 'android', label: 'Android version (Settings → About phone)', style: TextInputStyle.Short, required: false, max_length: 20, placeholder: '14' }] }
      ]
    })
  }
  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isModalSubmit() || i.customId !== 'beta:form' || i.guildId !== GUILD_ID) return
    const me = { id: i.user.id, name: i.member?.displayName || i.user.username }
    const email = i.fields.getTextInputValue('email').trim()
    const device = [i.fields.getTextInputValue('device'), i.fields.getTextInputValue('android') && 'Android ' + i.fields.getTextInputValue('android')].filter(Boolean).join(' · ')
    try {
      const r = await rpc('zt_bot_beta', { p_discord: me.id, p_name: me.name, p_action: 'enroll', p_email: email, p_device: device })
      const say = (content) => i.reply({ content, flags: MessageFlags.Ephemeral })
      if (r.result === 'bad_email') return say('That email doesn\'t look right. Run `/beta` again.')
      if (r.result === 'closed') return say('Beta sign-ups just closed. You\'re on the waitlist.')
      if (r.result === 'full') return say(`All ${r.cap} spots are taken 😭 You're on the waitlist for the next round.`)
      const tester = role('beta')
      if (tester) await i.member.roles.add(tester, 'Play Store beta').catch(() => {})
      chan('admin')?.send({ content: `🧪 Beta tester ${r.testers}/${r.cap}: <@${me.id}>${r.result === 'updated' ? ' (updated their info)' : ''}`, allowedMentions: { parse: [] } }).catch(() => {})
      return say(`🧪 You're in! Tester **${r.testers}/${r.cap}**.\nWe'll add your Google account to the Play Store test, then post the opt-in link in <#${chan('betanews')?.id}>. Keep the app installed for the whole test (Google needs at least 14 days).\nYour email is only seen by the ZeeT admins.`)
    } catch (e) { log('! beta form', e.message); return i.reply({ content: "We're cooked. Try again?", flags: MessageFlags.Ephemeral }).catch(() => {}) }
  })

  // ---------- personal invites + 📣 Promoter (promotion rewards; an admin turns them on in the app) ----------
  const uses = new Map()
  const invites = async () => { const g = getGuild(); return g ? g.invites.fetch().catch((e) => (log('! invites', e.message), null)) : null }
  async function loadInvites() { const list = await invites(); if (list) { uses.clear(); for (const i of list.values()) uses.set(i.code, i.uses || 0) } }
  client.on(Events.InviteCreate, (i) => uses.set(i.code, i.uses || 0))
  client.on(Events.GuildMemberAdd, async (m) => {
    if (m.guild.id !== GUILD_ID || m.user.bot) return
    const list = await invites()
    if (!list) return
    const hit = [...list.values()].filter((i) => (i.uses || 0) > (uses.get(i.code) ?? 0)) // the code that just went up by one
    for (const i of list.values()) uses.set(i.code, i.uses || 0)
    if (hit.length !== 1) return // two people at once: don't guess
    const r = await rpc('zt_bot_join', { p_member: m.id, p_code: hit[0].code }).catch((e) => (log('! join', e.message), null))
    if (r?.ok) log('invite credit', r.inviter, '->', m.id)
  })
  async function syncPromoters() {
    const g = getGuild(), r = role('promoter')
    if (!g || !r) return
    try {
      const ids = new Set(await rpc('zt_bot_promoters', {}))
      for (const id of ids) { const m = g.members.cache.get(id); if (m && !m.roles.cache.has(r.id)) { await m.roles.add(r, 'ZeeT Promoter tier').catch(() => {}); log('promoter', m.displayName) } }
      if (ids.size) for (const m of r.members.values()) if (!ids.has(m.id)) await m.roles.remove(r, 'Promo tier no longer held').catch(() => {})
    } catch (e) { log('! promoters', e.message) }
  }
  async function inviteReply(i, me, eph) {
    let p = await rpc('zt_bot_promo', { p_discord: me.id })
    const list = p.code ? await invites() : null
    if (!p.code || (list && !list.has(p.code))) { // none yet, or someone deleted it
      const inv = await (chan('welcome') || i.channel).createInvite({ maxAge: 0, maxUses: 0, unique: true, reason: 'Personal invite for ' + me.name })
      uses.set(inv.code, 0)
      await rpc('zt_bot_invite_code', { p_owner: me.id, p_code: inv.code })
      p = { ...p, code: inv.code }
    }
    const tiers = [[3, '📣 Hype Starter'], [10, '🚀 Promoter + role'], [25, '👑 Ambassador']]
    return eph(`**Your ZeeT Chat invite:** https://discord.gg/${p.code}\n` +
      (p.on
        ? `${p.joined} joined with it. **${p.count}** real ${p.count === 1 ? 'person' : 'people'} so far (your ZeeT friend link counts too).\n` +
          tiers.map(([n, t]) => `${p.claimed.includes(n) ? '✅' : p.count >= n ? '🎁 claim in the app →' : '⬜'} ${n}: ${t}`).join('\n') +
          `\n-# Counts once they link ZeeT and use it on 3 days. ${p.linked ? 'Claim in ZeeT → Progress.' : 'Link ZeeT (`/link`) to claim.'}`
        : 'Share it with your friends! Promo rewards aren\'t on yet, but your invites are already being counted.'), { components: [appBtn('Open ZeeT')] })
  }

  // ---------- slash commands ----------
  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isChatInputCommand() || i.guildId !== GUILD_ID) return
    const eph = (content, extra = {}) => i.reply({ content, flags: MessageFlags.Ephemeral, ...extra }).catch(() => {})
    const me = { id: i.user.id, name: i.member?.displayName || i.user.username }
    try {
      if (['checkin', 'trivia', 'scramble', 'rps', '8ball'].includes(i.commandName)) {
        const no = await weekly(me, i.commandName)
        if (no) return eph(no, { components: [appBtn('Open ZeeT')] })
      }
      switch (i.commandName) {
        case 'checkin': {
          const r = await reward(me, 'daily', PAY.checkin)
          return i.reply({ content: `📅 Weekly check-in done!${r.note || (r.linked ? '' : ' Link ZeeT (`/link`) to get Aura for this.')}${after()}`, components: [appBtn('Open ZeeT')] })
        }
        case 'trivia': return trivia(i, me)
        case 'scramble': return scramble(i, me)
        case 'rps': {
          const you = i.options.getString('pick'), bot = pick(['rock', 'paper', 'scissors'])
          const E = { rock: '🪨', paper: '📄', scissors: '✂️' }
          const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' }
          const res = you === bot ? 'draw' : beats[you] === bot ? 'win' : 'loss'
          const r = await reward(me, res === 'win' ? 'win' : 'play', res === 'win' ? PAY.rps : 0)
          return i.reply({ content: `${E[you]} vs ${E[bot]} · ${res === 'win' ? `**W!**${r.note}` : res === 'draw' ? 'Draw 🤝' : 'L, I win this one 😎'}${after()}`, components: [appBtn()] })
        }
        case '8ball': {
          const r = await reward(me, 'play', PAY['8ball'])
          return i.reply({ content: `🎱 *${i.options.getString('question').replace(/@/g, '@​')}*\n**${pick(EIGHTBALL)}**${r.note}${after()}`, allowedMentions: { parse: [] } })
        }
        case 'rank': {
          const r = await rpc('zt_bot_rank', { p_discord: i.user.id })
          return eph(`**Your ZeeT Chat stats**\n🏆 ${r.ws} W's${r.place ? ` (#${r.place})` : ''} · 🎮 ${r.games} games\n` +
            (r.linked ? `✨ ${r.aura} Aura sent to ZeeT from Discord` : '🔗 Not linked yet: `/link` so your weekly games drop Aura on ZeeT.'), { components: [appBtn('Open ZeeT')] })
        }
        case 'leaderboard': return i.reply({ embeds: [await boardEmbed()], allowedMentions: { parse: [] } })
        case 'ask': {
          await i.deferReply()
          const q = i.options.getString('question')
          const answer = await askAI({ author: { id: i.user.id } }, q)
          return i.editReply({ content: `> ${q.replace(/@/g, '@​').slice(0, 200)}\n${answer}`, allowedMentions: { parse: [] } })
        }
        case 'beta': {
          const st = await rpc('zt_bot_beta', { p_discord: me.id, p_name: me.name, p_action: 'state' })
          if (st.open && st.testers < st.cap) return betaForm(i)
          const r = await rpc('zt_bot_beta', { p_discord: me.id, p_name: me.name, p_action: 'signup' })
          if (r.new) chan('admin')?.send({ content: `📝 Beta waitlist +1: <@${me.id}> (${r.waiting} waiting)`, allowedMentions: { parse: [] } }).catch(() => {})
          return eph(st.open
            ? `All ${st.cap} beta spots are taken right now. You're on the waitlist (#${r.waiting}) for the next round.`
            : `🧪 You're on the waitlist for the ZeeT Android beta!\nWhen the Play Store test opens we'll ping you here. Then run \`/beta\` again to grab a spot (${st.cap} spots, first come first served).`)
        }
        case 'invite': return await inviteReply(i, me, eph)
        case 'link': return eph('**Link ZeeT ↔ Discord**\n1. Open ZeeT\n2. Settings → Gamer cards → **Connect Discord**\n3. Done: you get 💜 ZeeT Gang here, your game shows live on your card, and your weekly Discord games drop Aura in ZeeT.', { components: [appBtn('Open ZeeT')] })
        case 'betaadmin': {
          const sub = i.options.getSubcommand()
          if (sub === 'open' || sub === 'close') {
            const r = await rpc('zt_bot_beta', { p_discord: me.id, p_name: me.name, p_action: sub, p_cap: i.options.getInteger('spots') })
            if (sub === 'open') chan('drops')?.send({ content: `🧪 **The ZeeT Android beta is open!** ${r.cap} spots, first come first served. Run \`/beta\` and fill the form to join the Play Store test.` }).catch(() => {})
            return eph(sub === 'open' ? `Beta open: ${r.testers}/${r.cap} spots taken, ${r.waiting} on the waitlist. I posted it in updates. Ping the waitlist if you want.` : `Beta closed. ${r.testers} testers, ${r.waiting} waiting.`)
          }
          if (sub === 'give' || sub === 'remove') {
            const u = i.options.getUser('user'), mem = await i.guild.members.fetch(u.id).catch(() => null)
            await rpc('zt_bot_beta', { p_discord: u.id, p_name: mem?.displayName || u.username, p_action: sub })
            const r = role('beta')
            if (mem && r) await (sub === 'give' ? mem.roles.add(r, 'Given by ' + me.name) : mem.roles.remove(r, 'Removed by ' + me.name)).catch(() => {})
            return eph(sub === 'give' ? `🧪 <@${u.id}> is a Beta Tester now. Ask them to run \`/beta\` to add their Google email when sign-ups are open.` : `Removed Beta Tester from <@${u.id}>.`)
          }
          if (sub === 'list') {
            const r = await rpc('zt_bot_beta', { p_discord: me.id, p_name: me.name, p_action: 'list' })
            const testers = r.list.filter((x) => x.status === 'tester'), wait = r.list.filter((x) => x.status === 'waiting')
            const emails = testers.map((x) => x.email).filter(Boolean)
            const text = [`**Testers ${testers.length}/${r.cap}** (beta ${r.open ? 'open' : 'closed'})`,
              ...testers.map((x) => `• <@${x.id}> · ${x.email || '_no email yet_'} · ${x.device || ''}`),
              `**Waitlist ${wait.length}**`, ...wait.slice(0, 40).map((x) => `• <@${x.id}>`),
              emails.length ? `\n**Paste into Play Console → Testers (email list):**\n\`\`\`\n${emails.join(',\n')}\n\`\`\`` : ''].join('\n')
            return eph(text.slice(0, 1990), { allowedMentions: { parse: [] } })
          }
          return
        }
        case 'poll': {
          const opts = i.options.getString('options').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 6)
          if (opts.length < 2) return eph('Give 2 to 6 answers split with |')
          const ch = chan('polls') || i.channel
          await ch.send({ poll: { question: { text: i.options.getString('question') }, answers: opts.map((text) => ({ text: text.slice(0, 55) })), duration: i.options.getInteger('hours') || 48, allowMultiselect: false } })
          return eph(`Posted in <#${ch.id}>.`)
        }
      }
    } catch (e) {
      log('! cmd', i.commandName, e.message)
      return i.deferred || i.replied ? i.editReply({ content: "We're cooked. Try again?" }).catch(() => {}) : eph("We're cooked. Try again?")
    }
  })

  client.on(Events.GuildMemberUpdate, (a, b) => { if (b.guild.id === GUILD_ID && !!a.premiumSince !== !!b.premiumSince) syncBoosters() })

  return async function start() {
    const g = getGuild()
    await g.commands.set(COMMANDS).then(() => log('commands', COMMANDS.length)).catch((e) => log('! commands', e.message))
    syncBoard(); autoPoll(); syncBoosters(); events(); syncForums(); loadInvites().then(syncPromoters)
    setInterval(syncBoard, 10 * 60000)
    setInterval(autoPoll, 60 * 60000)
    setInterval(syncBoosters, 10 * 60000)
    setInterval(events, 60000)
    setInterval(syncForums, 60000)
    setInterval(syncPromoters, 10 * 60000)
  }
}
