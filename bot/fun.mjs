// ZeeT Bot extras: slash-command games, daily, rank + leaderboard, polls, booster perks, events.
// Discord only ever drops a little Aura (max 100 a day, verified ZeeT links only; the database
// enforces it) and never XP or levels. W's are a Discord-only score for the server leaderboard.
import { Events, MessageFlags, ButtonStyle, ComponentType, GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel, GuildScheduledEventStatus, ApplicationCommandOptionType as O } from 'discord.js'
import { TRIVIA, WORDS, POLLS, EIGHTBALL } from './banks.mjs'

const pick = (a) => a[Math.floor(Math.random() * a.length)]
const shuffle = (w) => { let s; do { s = [...w].sort(() => Math.random() - 0.5).join('') } while (s === w); return s }

export const COMMANDS = [
  { name: 'daily', description: 'Claim your daily drop and keep your streak going' },
  { name: 'trivia', description: 'Quick trivia question. First right answer wins' },
  { name: 'scramble', description: 'Unscramble the word. First to type it wins' },
  { name: 'rps', description: 'Rock paper scissors vs ZeeT Bot',
    options: [{ type: O.String, name: 'pick', description: 'Your move', required: true,
      choices: [['🪨 Rock', 'rock'], ['📄 Paper', 'paper'], ['✂️ Scissors', 'scissors']].map(([name, value]) => ({ name, value })) }] },
  { name: '8ball', description: 'Ask the magic 8-ball', options: [{ type: O.String, name: 'question', description: 'Yes or no question', required: true, max_length: 200 }] },
  { name: 'rank', description: 'Your W\'s, streak and Discord Aura today' },
  { name: 'leaderboard', description: 'Top 10 in ZeeT Chat' },
  { name: 'ask', description: 'Ask ZeeT Bot (kid-safe AI, can be wrong)', options: [{ type: O.String, name: 'question', description: 'What do you want to know?', required: true, max_length: 600 }] },
  { name: 'beta', description: 'Join or leave the ZeeT Beta Lab' },
  { name: 'link', description: 'How to link ZeeT and get the 💜 ZeeT Gang role' },
  { name: 'poll', description: 'Mods: post a poll in 📊 polls', default_member_permissions: String(1n << 13n),
    options: [{ type: O.String, name: 'question', description: 'The question', required: true, max_length: 280 },
      { type: O.String, name: 'options', description: 'Answers split with | (2 to 6)', required: true, max_length: 300 },
      { type: O.Integer, name: 'hours', description: 'How long it runs (default 48)', min_value: 1, max_value: 168 }] }
]

// recurring events the bot keeps scheduled (time zone in EVENT_TZ, default US Eastern)
const EVENTS = [
  { name: '🎮 Game Night', day: 5, hour: 20, mins: 120, chan: 'gamevc', ping: 'pinggame',
    description: 'Pull up to the Game Night voice channel and squad up. Linked to ZeeT? Hanging in the voice channel during the event drops Aura (Discord max 100 a day). Follow the rules or no drops.' },
  { name: '🧠 Trivia Night', day: 0, hour: 19, mins: 60, chan: 'yapsesh', trivia: true,
    description: 'ZeeT Bot drops a trivia question in 🎲 games every 3 minutes. First right answer gets a W. Hang in Yap Sesh for bonus Aura (linked accounts, Discord max 100 a day).' }
]

export function setupFun({ client, getGuild, rpc, chan, role, log, askAI, GUILD_ID }) {
  const TZ = process.env.EVENT_TZ || 'America/New_York'
  const cooldown = new Map()
  const busy = new Set() // channel ids with a game running

  async function reward(user, kind, aura) {
    try {
      const r = await rpc('zt_bot_stat', { p_discord: user.id, p_name: user.name, p_kind: kind, p_aura: aura })
      if (r.already) return r
      r.note = !aura ? '' : r.aura > 0 ? ` **+${r.aura} Aura** on ZeeT.` : r.linked ? ' (Discord Aura maxed for today.)' : ' Link ZeeT (`/link`) to get Aura for this.'
      return r
    } catch (e) { log('! reward', e.message); return { note: '' } }
  }
  const cool = (id, ms) => { const left = ms - (Date.now() - (cooldown.get(id) || 0)); if (left > 0) return Math.ceil(left / 1000); cooldown.set(id, Date.now()); return 0 }

  // ---------- trivia ----------
  async function runTrivia(channel, starter) {
    if (busy.has(channel.id)) return false
    busy.add(channel.id)
    const t = pick(TRIVIA)
    const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5)
    const msg = await channel.send({
      embeds: [{ color: 0x5dade2, title: '🧠 Trivia', description: `**${t.q}**\n\nFirst right answer wins. 20 seconds, one try each.`, footer: starter ? { text: `Started by ${starter}` } : undefined }],
      components: [{ type: 1, components: order.map((i) => ({ type: 2, style: ButtonStyle.Secondary, custom_id: 'tv:' + i, label: t.o[i].slice(0, 80) })) }]
    })
    const tried = new Set()
    let winner = null
    const col = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 20000 })
    col.on('collect', async (b) => {
      if (tried.has(b.user.id)) return b.reply({ content: 'One try each, no cap.', flags: MessageFlags.Ephemeral }).catch(() => {})
      tried.add(b.user.id)
      if (+b.customId.slice(3) === t.a && !winner) {
        winner = b.user
        col.stop('won')
        const r = await reward({ id: b.user.id, name: b.member?.displayName || b.user.username }, 'win', 10)
        return b.reply({ content: `✅ W! You got it.${r.note}`, flags: MessageFlags.Ephemeral }).catch(() => {})
      }
      reward({ id: b.user.id, name: b.member?.displayName || b.user.username }, 'play', 0)
      return b.reply({ content: '❌ Nope.', flags: MessageFlags.Ephemeral }).catch(() => {})
    })
    col.on('end', async () => {
      busy.delete(channel.id)
      await msg.edit({
        embeds: [{ color: winner ? 0x57f287 : 0x99aab5, title: '🧠 Trivia', description: `**${t.q}**\n\nAnswer: **${t.o[t.a]}**\n${winner ? `🏆 <@${winner.id}> got it first!` : 'Nobody got it. Next time 👀'}` }],
        components: [], allowedMentions: { parse: [] }
      }).catch(() => {})
    })
    return true
  }

  // ---------- scramble ----------
  async function runScramble(channel) {
    if (busy.has(channel.id)) return false
    busy.add(channel.id)
    const w = pick(WORDS)
    const msg = await channel.send({ embeds: [{ color: 0xf0b232, title: '🔤 Scramble', description: `Unscramble this: **\`${shuffle(w).toUpperCase()}\`**\nType it in chat. 30 seconds!` }] })
    const col = channel.createMessageCollector({ time: 30000, filter: (m) => !m.author.bot && m.content.trim().toLowerCase() === w })
    col.on('collect', async (m) => {
      col.stop('won')
      const r = await reward({ id: m.author.id, name: m.member?.displayName || m.author.username }, 'win', 10)
      m.reply({ content: `✅ W! It was **${w}**.${r.note}`, allowedMentions: { repliedUser: false } }).catch(() => {})
    })
    col.on('end', (_c, why) => {
      busy.delete(channel.id)
      if (why !== 'won') msg.reply({ content: `⏰ Time! It was **${w}**.` }).catch(() => {})
    })
    return true
  }

  // ---------- leaderboard ----------
  async function boardEmbed() {
    const rows = await rpc('zt_bot_board', {})
    const medal = ['🥇', '🥈', '🥉']
    return {
      color: 0xf5c542, title: '🏆 ZeeT Chat leaderboard',
      description: rows.length
        ? rows.map((r, i) => `${medal[i] || `**${i + 1}.**`} <@${r.discord_id}> · **${r.ws}** W${r.ws === 1 ? '' : "'s"}${r.streak > 1 ? ` · 🔥${r.streak}` : ''}`).join('\n')
        : 'Nobody on the board yet. Run `/trivia` or `/scramble` in 🎲 games!',
      footer: { text: 'W\'s come from /trivia, /scramble and /rps. Discord is just for fun: you level up in the ZeeT app.' },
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
      const last = (await ch.messages.fetch({ limit: 20 })).find((m) => m.author.id === client.user.id && m.poll)
      if (last && Date.now() - last.createdTimestamp < 3 * 864e5) return
      const used = new Set((await ch.messages.fetch({ limit: 50 })).filter((m) => m.poll).map((m) => m.poll.question.text))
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

  // ---------- events: keep the next one scheduled, start/stop them, drop Aura to people in the VC ----------
  const parts = (t) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(t).map((x) => [x.type, x.value]))
  const offset = (t) => { const p = parts(new Date(t)); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t }
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  function nextAt(day, hour) {
    for (let i = 0; i < 8; i++) {
      const p = parts(new Date(Date.now() + i * 864e5))
      const guess = Date.UTC(+p.year, +p.month - 1, +p.day, hour)
      const t = guess - offset(guess)
      if (parts(new Date(t)).weekday === DAYS[day] && t > Date.now() + 3600e3) return new Date(t)
    }
  }
  let triviaTick = 0
  async function events() {
    const g = getGuild()
    if (!g) return
    try {
      const list = await g.scheduledEvents.fetch()
      for (const e of EVENTS) {
        const vc = chan(e.chan)
        if (!vc) continue
        const mine = list.filter((x) => x.name === e.name && x.creatorId === client.user.id)
        const live = mine.find((x) => x.status === GuildScheduledEventStatus.Active)
        const due = mine.find((x) => x.status === GuildScheduledEventStatus.Scheduled && x.scheduledStartTimestamp <= Date.now())
        if (due) {
          await due.setStatus(GuildScheduledEventStatus.Active)
          const ping = e.ping && role(e.ping)
          chan('pullup')?.send({ content: `${ping ? `<@&${ping.id}> ` : ''}**${e.name}** is live! Pull up to <#${vc.id}> 🔥`, allowedMentions: { roles: ping ? [ping.id] : [] } }).catch(() => {})
          log('event live', e.name)
        }
        if (live) {
          if (Date.now() > live.scheduledStartTimestamp + e.mins * 60000) { await live.setStatus(GuildScheduledEventStatus.Completed); log('event done', e.name) }
          else {
            // every 5 minutes: Aura for linked people hanging in the event voice channel (not deafened)
            if (new Date().getMinutes() % 5 === 0)
              for (const m of vc.members.values()) if (!m.user.bot && !m.voice.selfDeaf) await reward({ id: m.id, name: m.displayName }, 'event', 10)
            if (e.trivia && ++triviaTick % 3 === 0 && chan('games')) runTrivia(chan('games'), e.name)
          }
        }
        if (!mine.some((x) => x.status === GuildScheduledEventStatus.Scheduled || x.status === GuildScheduledEventStatus.Active)) {
          const at = nextAt(e.day, e.hour)
          if (at) {
            await g.scheduledEvents.create({ name: e.name, scheduledStartTime: at, scheduledEndTime: new Date(+at + e.mins * 60000),
              privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly, entityType: GuildScheduledEventEntityType.Voice, channel: vc, description: e.description })
            log('event scheduled', e.name, at.toISOString())
          }
        }
      }
    } catch (e) { log('! events', e.message) }
  }

  // ---------- slash commands ----------
  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isChatInputCommand() || i.guildId !== GUILD_ID) return
    const eph = (content) => i.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {})
    const me = { id: i.user.id, name: i.member?.displayName || i.user.username }
    try {
      switch (i.commandName) {
        case 'daily': {
          const r = await reward(me, 'daily', 0)
          if (r.already) return eph(`Already claimed today. Streak: 🔥${r.streak}. Come back tomorrow!`)
          const bonus = await reward(me, 'event', 20 + Math.min(r.streak || 1, 5) * 2)
          return i.reply({ content: `📅 Daily claimed! Streak **🔥${r.streak}**.${bonus.note}` })
        }
        case 'trivia': {
          const wait = cool('g' + i.user.id, 15000)
          if (wait) return eph(`Chill ${wait}s.`)
          if (busy.has(i.channelId)) return eph('A game is already running here.')
          await eph('Bet, here it comes 👇')
          return runTrivia(i.channel, i.member?.displayName)
        }
        case 'scramble': {
          const wait = cool('g' + i.user.id, 15000)
          if (wait) return eph(`Chill ${wait}s.`)
          if (busy.has(i.channelId)) return eph('A game is already running here.')
          await eph('Bet, here it comes 👇')
          return runScramble(i.channel)
        }
        case 'rps': {
          const wait = cool('r' + i.user.id, 5000)
          if (wait) return eph(`Chill ${wait}s.`)
          const you = i.options.getString('pick'), bot = pick(['rock', 'paper', 'scissors'])
          const E = { rock: '🪨', paper: '📄', scissors: '✂️' }
          const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' }
          const res = you === bot ? 'draw' : beats[you] === bot ? 'win' : 'loss'
          const r = await reward(me, res === 'win' ? 'win' : 'play', res === 'win' ? 5 : 0)
          return i.reply({ content: `${E[you]} vs ${E[bot]} · ${res === 'win' ? `**W!**${r.note}` : res === 'draw' ? 'Draw 🤝' : 'L, I win this one 😎'}` })
        }
        case '8ball': return i.reply({ content: `🎱 *${i.options.getString('question').replace(/@/g, '@​')}*\n**${pick(EIGHTBALL)}**`, allowedMentions: { parse: [] } })
        case 'rank': {
          const r = await rpc('zt_bot_rank', { p_discord: i.user.id })
          return eph(`**Your ZeeT Chat stats**\n🏆 ${r.ws} W's${r.place ? ` (#${r.place})` : ''} · 🎮 ${r.games} games · 🔥 ${r.streak} day streak\n` +
            (r.linked ? `✨ Discord Aura today: ${r.today}/100 (${r.aura} total)` : '🔗 Not linked yet: `/link` to turn W\'s and dailies into Aura on ZeeT.'))
        }
        case 'leaderboard': return i.reply({ embeds: [await boardEmbed()], allowedMentions: { parse: [] } })
        case 'ask': {
          const wait = cool('a' + i.user.id, 20000)
          if (wait) return eph(`Chill ${wait}s, then ask again.`)
          await i.deferReply()
          const q = i.options.getString('question')
          const answer = await askAI({ author: { id: i.user.id } }, q)
          return i.editReply({ content: `> ${q.replace(/@/g, '@​').slice(0, 200)}\n${answer}`, allowedMentions: { parse: [] } })
        }
        case 'beta': {
          const r = role('beta')
          if (!r) return eph('Beta Lab isn\'t set up yet.')
          if (i.member.roles.cache.has(r.id)) { await i.member.roles.remove(r); return eph('You left the Beta Lab. Come back any time with `/beta`.') }
          await i.member.roles.add(r)
          return eph(`🧪 You're a Beta Tester now! Check <#${chan('betanews')?.id}> for what to test. Report bugs in <#${chan('betabugs')?.id}>. Beta stuff can break, that's the point.`)
        }
        case 'link': return eph('**Link ZeeT ↔ Discord**\n1. Open ZeeT: https://zeetchat.vercel.app\n2. Settings → Gamer cards → **Connect Discord**\n3. Done: you get 💜 ZeeT Gang here, your game shows live on your card, and W\'s/dailies drop a little Aura (max 100 a day).')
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
      return i.deferred ? i.editReply("We're cooked. Try again?").catch(() => {}) : eph("We're cooked. Try again?")
    }
  })

  client.on(Events.GuildMemberUpdate, (a, b) => { if (b.guild.id === GUILD_ID && !!a.premiumSince !== !!b.premiumSince) syncBoosters() })

  return async function start() {
    const g = getGuild()
    await g.commands.set(COMMANDS).then(() => log('commands', COMMANDS.length)).catch((e) => log('! commands', e.message))
    syncBoard(); autoPoll(); syncBoosters(); events()
    setInterval(syncBoard, 10 * 60000)
    setInterval(autoPoll, 60 * 60000)
    setInterval(syncBoosters, 10 * 60000)
    setInterval(events, 60000)
  }
}
