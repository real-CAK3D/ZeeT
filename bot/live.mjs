// ZeeT Bot, the app side:
//  * live rooms: when a room whose owner turned on "Show in ZeeT Chat" has 2+ people in the call, a card
//    with a Pull up button goes in 🔴 live-rooms. The count updates; the card is removed when it ends.
//  * /card: your own ZeeT gamer card, in any server or DM (people add ZeeT Bot to their own account).
import { Events, MessageFlags, ButtonStyle, ApplicationIntegrationType, InteractionContextType } from 'discord.js'

const APP = 'https://zeetchat.vercel.app'
const MODE = { chill: 'Chilling', study: 'Studying', workout: 'Working out', gaming: 'Gaming' }
const clean = (s, n = 100) => String(s || '').replace(/[`*_~|<>\[\]()#@\\]/g, '').slice(0, n)
const link = (label, url) => ({ type: 1, components: [{ type: 2, style: ButtonStyle.Link, url, label }] })
const level = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 10)) + 1

// global, so it also works where ZeeT Bot isn't a member
export const CARD = {
  name: 'card', description: 'Show your ZeeT gamer card',
  integrationTypes: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
  contexts: [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel]
}

export function cardEmbed(p) {
  const l = level(p.xp), lo = (l - 1) ** 2 * 10, hi = l ** 2 * 10
  const bar = Math.max(0, Math.min(10, Math.round(((p.xp - lo) / (hi - lo)) * 10)))
  const fresh = (x) => x?.at && Date.now() - x.at < 6 * 3600e3
  const now = fresh(p.streaming) ? `🔴 Live on ${clean(p.streaming.platform, 30)}: ${clean(p.streaming.title)}`
    : p.online && fresh(p.game) ? `🎮 Playing **${clean(p.game.title)}**${p.game.detail ? ' · ' + clean(p.game.detail, 80) : ''}`
    : p.online && fresh(p.listening) ? `🎧 ${clean(p.listening.track)} · ${clean(p.listening.artist, 60)}`
    : p.game?.title ? `⏱️ Last played ${clean(p.game.title)}` : ''
  const mins = p.mins_gaming || 0
  return {
    color: parseInt(/^#([0-9a-f]{6})$/i.exec(p.color || '')?.[1] || 'a855f7', 16),
    author: { name: 'ZeeT gamer card' }, title: clean(p.name, 40) || p.handle, url: `${APP}/f/${encodeURIComponent(p.handle)}`,
    description: `@${p.handle}\n**Level ${l}** ${'▰'.repeat(bar)}${'▱'.repeat(10 - bar)}${now ? '\n\n' + now : ''}`,
    fields: [
      { name: 'Gaming', value: mins >= 60 ? Math.round(mins / 60) + 'h' : mins + 'm', inline: true },
      { name: 'Best streak', value: `${p.best_streak || 0}d`, inline: true },
      { name: 'Badges', value: String(p.badges || 0), inline: true }],
    ...(/^https:\/\//.test(p.avatar_url || '') ? { thumbnail: { url: p.avatar_url } } : {})
  }
}

export function setupLive({ client, getGuild, rpc, chan, log }) {
  const cards = new Map() // room code -> { msg, n }
  const body = (r) => ({
    embeds: [{ color: 0xff3d6e, title: `${r.emoji || '🔴'} ${clean(r.name, 60)} is live`, description: `**${r.n}** in the call rn · ${MODE[r.mode] || 'Hanging out'}\nThe room owner opened this to ZeeT Chat. Anyone can pull up.` }],
    components: [link('Pull up', `${APP}/j/${r.code}`)], allowedMentions: { parse: [] }
  })
  let busy = false
  async function sync() {
    const ch = chan('live')
    if (!ch || busy) return
    busy = true
    try {
      const rooms = new Map((await rpc('zt_bot_live_rooms', {})).map((r) => [r.code, r]))
      for (const r of rooms.values()) {
        const c = cards.get(r.code)
        if (!c && r.n >= 2) { cards.set(r.code, { msg: await ch.send(body(r)), n: r.n, name: r.name }); log('live room', r.n) }
        else if (c && (c.n !== r.n || c.name !== r.name)) { await c.msg.edit(body(r)); c.n = r.n; c.name = r.name }
      }
      for (const [code, c] of cards) if (!rooms.has(code)) { await c.msg.delete().catch(() => {}); cards.delete(code) }
    } catch (e) { log('! live', e.message) } finally { busy = false }
  }

  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isChatInputCommand() || i.commandName !== 'card') return
    try {
      const p = await rpc('zt_bot_profile', { p_discord: i.user.id })
      if (!p) return await i.reply({ content: 'Link your Discord in ZeeT first: Settings → Gamer cards → **Connect Discord**. Then run `/card` anywhere.', flags: MessageFlags.Ephemeral, components: [link('Open ZeeT', APP)] })
      await i.reply({ embeds: [cardEmbed(p)], components: [link('Add me on ZeeT', `${APP}/f/${encodeURIComponent(p.handle)}`)], allowedMentions: { parse: [] } })
    } catch (e) { log('! card', e.message); if (!i.replied) await i.reply({ content: "We're cooked. Try again?", flags: MessageFlags.Ephemeral }).catch(() => {}) }
  })

  return async function start() {
    await client.application.commands.create(CARD).then(() => log('global /card')).catch((e) => log('! card cmd', e.message))
    // cards from before a restart are stale: clear them, live ones come right back
    const ch = getGuild() && chan('live')
    if (ch) for (const m of (await ch.messages.fetch({ limit: 50 }).catch(() => new Map())).values()) if (m.author.id === client.user.id && m.embeds[0]?.title?.endsWith('is live')) await m.delete().catch(() => {})
    sync()
    setInterval(sync, 30000)
  }
}
