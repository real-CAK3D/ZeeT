// One-off: switch ZeeT Chat's role, category and channel names from bold capitals (𝗪𝗘𝗟𝗖𝗢𝗠𝗘)
// to small caps (ᴡᴇʟᴄᴏᴍᴇ), renaming in place (same IDs, permissions and messages).
//   node --env-file=.env rename-style.mjs
import { REST, Routes } from 'discord.js'
import { caps } from './layout.mjs'

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN)
const G = process.env.GUILD_ID
const A = 0x1d5d4, D = 0x1d7ec
const toSmall = (name) =>
  [...name].map((c) => {
    const cp = c.codePointAt(0)
    if (cp >= A && cp < A + 26) return caps(String.fromCharCode(97 + cp - A))
    if (cp >= D && cp < D + 10) return String.fromCharCode(48 + cp - D)
    return c
  }).join('')

for (const r of await rest.get(Routes.guildRoles(G))) {
  const n = toSmall(r.name)
  if (n !== r.name) { await rest.patch(Routes.guildRole(G, r.id), { body: { name: n } }); console.log('role', n) }
}
for (const c of await rest.get(Routes.guildChannels(G))) {
  const n = toSmall(c.name)
  if (n !== c.name) { await rest.patch(Routes.channel(c.id), { body: { name: n } }); console.log('channel', n) }
}
console.log('done')
