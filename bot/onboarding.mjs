// Sets up Discord's own onboarding + welcome screen for ZeeT Chat (needs Community turned on).
// New members answer these questions when they join; Channels & Roles lets them change later.
//   node --env-file=.env onboarding.mjs
import { REST, Routes } from 'discord.js'
import { ROLES, CATEGORIES } from './layout.mjs'

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN)
const G = process.env.GUILD_ID
const roles = await rest.get(Routes.guildRoles(G))
const chans = await rest.get(Routes.guildChannels(G))
const R = (k) => roles.find((r) => r.name === ROLES[k].name)?.id
const def = Object.fromEntries(CATEGORIES.flatMap((c) => c.channels.map((ch) => [ch.key, ch])))
const C = (k) => chans.find((c) => c.name === def[k].name)?.id
const PUBLIC = ['wsg', 'welcome', 'rules', 'about', 'drops', 'changelog', 'ask']
for (const k of PUBLIC) if (!C(k)) throw new Error('missing channel ' + k)

// new questions/answers need IDs in Discord's snowflake format; keep the ones Discord already has
const old = await rest.get(`/guilds/${G}/onboarding`).catch(() => ({ prompts: [] }))
let seq = 0n
const snow = () => String(((BigInt(Date.now()) - 1420070400000n) << 22n) + seq++)
const oldPrompt = (title) => old.prompts?.find((p) => p.title === title)
const opt = (title, description, emoji_name, { roles: r = [], channels: c = [] } = {}) =>
  ({ id: old.prompts?.flatMap((p) => p.options).find((o) => o.title === title)?.id || snow(), title, description, emoji_name, role_ids: r.map(R), channel_ids: c.map(C) })

const body = {
  enabled: true,
  mode: 0,
  default_channel_ids: PUBLIC.map(C),
  prompts: [
    { id: oldPrompt('What are you here for?')?.id || snow(), type: 0, title: 'What are you here for?', single_select: false, required: true, in_onboarding: true,
      options: [
        opt('Hang out & yap', 'Opens The Hang + The Club: chat, memes, games, polls, voice', '💬', { roles: ['yapper'], channels: ['yap', 'clips', 'memes', 'vibes', 'yapsesh', 'games', 'suggest', 'bugreports', 'polls', 'board'] }),
        opt('Gaming', 'Opens Game Night + The Club: squads, game nights, bot games', '🎮', { roles: ['gamer'], channels: ['pullup', 'gamevc', 'chillvc', 'games', 'suggest', 'bugreports', 'polls', 'board'] })
      ] },
    { id: oldPrompt('What do you play on?')?.id || snow(), type: 0, title: 'What do you play on?', single_select: false, required: false, in_onboarding: true,
      options: [
        opt('PlayStation', 'Unlocks the PlayStation squad channel', '🟦', { roles: ['ps'], channels: ['c_ps'] }),
        opt('Xbox', 'Unlocks the Xbox squad channel', '🟩', { roles: ['xbox'], channels: ['c_xbox'] }),
        opt('PC', 'Unlocks the PC squad channel', '🖥️', { roles: ['pc'], channels: ['c_pc'] }),
        opt('Switch', 'Unlocks the Switch squad channel', '🟥', { roles: ['switch'], channels: ['c_switch'] }),
        opt('Mobile', 'Unlocks the Mobile squad channel', '📱', { roles: ['mobile'], channels: ['c_mobile'] })
      ] },
    { id: oldPrompt('Want pings?')?.id || snow(), type: 0, title: 'Want pings?', single_select: false, required: false, in_onboarding: true,
      options: [
        opt('ZeeT drops & news', 'Get pinged when ZeeT updates drop', '📢', { roles: ['pingdrops'] }),
        opt('Game night', 'Get pinged when a game night starts', '🎮', { roles: ['pinggame'] })
      ] }
  ]
}
await rest.put(`/guilds/${G}/onboarding`, { body })
console.log('· onboarding on')

await rest.patch(`/guilds/${G}/welcome-screen`, {
  body: {
    enabled: true,
    description: 'The hangout for the ZeeT gang: games, music, memes and squads. Keep it kind and kid-safe.',
    welcome_channels: [
      { channel_id: C('rules'), description: 'Read the rules first', emoji_name: '📜' },
      { channel_id: C('wsg'), description: 'Start here and pick your platforms', emoji_name: '👋' },
      { channel_id: C('about'), description: 'What ZeeT is', emoji_name: '💜' },
      { channel_id: C('ask'), description: 'Ask ZeeT Bot anything', emoji_name: '🤖' },
      { channel_id: C('drops'), description: 'ZeeT news and updates', emoji_name: '📢' }
    ]
  }
})
console.log('· welcome screen on')
console.log('done ✔')
