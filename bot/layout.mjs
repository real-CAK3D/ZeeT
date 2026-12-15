// ZeeT Chat server layout. setup.mjs builds this (safe to run again: it matches by name and
// fixes permissions, it never deletes anything). bot.mjs looks roles up by these same names.

// Small-caps letters (ᴡᴇʟᴄᴏᴍᴇ): Discord keeps them as-is in channel names. There's no
// small-caps x, so x stays a plain x.
const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'
export const caps = (s) => [...s.toLowerCase()].map((c) => (c >= 'a' && c <= 'z' ? [...SMALL][c.charCodeAt(0) - 97] : c)).join('')
// the first style (bold capitals), kept so rename-style.mjs can find the old names
const A = 0x1d5d4, D = 0x1d7ec
export const bold = (s) =>
  [...s.toUpperCase()].map((c) => (c >= 'A' && c <= 'Z' ? String.fromCodePoint(A + c.charCodeAt(0) - 65) : c >= '0' && c <= '9' ? String.fromCodePoint(D + c.charCodeAt(0) - 48) : c)).join('')

// permission bits
export const P = {
  INVITE: 1n << 0n, KICK: 1n << 1n, VIEW: 1n << 10n, SEND: 1n << 11n, MANAGE_MESSAGES: 1n << 13n,
  EMBED: 1n << 14n, ATTACH: 1n << 15n, HISTORY: 1n << 16n, REACT: 1n << 6n, AUDIT: 1n << 7n,
  EXT_EMOJI: 1n << 18n, CONNECT: 1n << 20n, SPEAK: 1n << 21n, MUTE: 1n << 22n, DEAFEN: 1n << 23n,
  MOVE: 1n << 24n, MANAGE_THREADS: 1n << 34n, PUBLIC_THREADS: 1n << 35n, THREAD_SEND: 1n << 38n,
  TIMEOUT: 1n << 40n
}

// roles, top to bottom (all sit under ZeeTBot's own role)
export const ROLES = {
  owner:   { name: '👑 ' + caps('Owner'),        color: 0xf5c542, hoist: true,  perms: 0n },
  mod:     { name: '🛡️ ' + caps('Mod'),          color: 0x3ba7ff, hoist: true,
             perms: P.KICK | P.AUDIT | P.MANAGE_MESSAGES | P.MANAGE_THREADS | P.TIMEOUT | P.MUTE | P.DEAFEN | P.MOVE },
  dayone:  { name: '🏆 ' + caps('Day One'),      color: 0xff7ad9, hoist: true,  perms: 0n },
  gang:    { name: '💜 ' + caps('ZeeT Gang'),    color: 0xa970ff, hoist: true,  perms: 0n },
  lockedin:{ name: '✅ ' + caps('Locked In'),    color: 0x57f287, hoist: false, perms: 0n },
  ps:      { name: '🎮 ' + caps('PlayStation'),  color: 0x2e6db4, perms: 0n },
  xbox:    { name: '🎮 ' + caps('Xbox'),         color: 0x107c10, perms: 0n },
  pc:      { name: '🖥️ ' + caps('PC'),           color: 0x9aa4b1, perms: 0n },
  switch:  { name: '🎮 ' + caps('Switch'),       color: 0xe60012, perms: 0n },
  mobile:  { name: '📱 ' + caps('Mobile'),       color: 0xf0b232, perms: 0n },
  pingdrops:{ name: '🔔 ' + caps('Drop Pings'),  color: 0, perms: 0n },
  pinggame:{ name: '🔔 ' + caps('Game Night Pings'), color: 0, perms: 0n }
}
export const PLATFORMS = ['ps', 'xbox', 'pc', 'switch', 'mobile']
export const PINGS = ['pingdrops', 'pinggame']

const CHAT = P.VIEW | P.SEND | P.HISTORY | P.REACT | P.EMBED | P.ATTACH | P.EXT_EMOJI | P.PUBLIC_THREADS | P.THREAD_SEND
const READ = P.VIEW | P.HISTORY | P.REACT
const VOICE = P.VIEW | P.CONNECT | P.SPEAK

// who: 'everyone' | role key | 'bot'.  allow/deny are permission bits
// "hidden until" = @everyone can't see it; a role unlocks it
const gated = (role, extra = CHAT) => [
  { who: 'everyone', deny: P.VIEW },
  { who: role, allow: extra },
  { who: 'mod', allow: CHAT },
  { who: 'bot', allow: CHAT }
]

export const CATEGORIES = [
  { key: 'spawn', name: '🌱 ' + caps('Spawn Point'), // everyone sees this, read-only
    perms: [{ who: 'everyone', allow: READ, deny: P.SEND | P.PUBLIC_THREADS }, { who: 'mod', allow: CHAT }, { who: 'bot', allow: CHAT }],
    channels: [
      { key: 'wsg',   name: '👋┃' + caps('wsg'),   topic: 'New here? Read the rules, then hit Lock in to unlock the server.' },
      { key: 'rules', name: '📜┃' + caps('rules'), topic: 'Server rules. Breaking them gets you timed out or banned.' },
      { key: 'drops', name: '📢┃' + caps('drops'), topic: 'New ZeeT updates and server news.' }
    ] },
  { key: 'hang', name: '💬 ' + caps('The Hang'), perms: gated('lockedin'), // after Lock in
    channels: [
      { key: 'yap',   name: '💬┃' + caps('yap'),        topic: 'General chat. Be cool.' },
      { key: 'clips', name: '🎬┃' + caps('clips-n-pics'), topic: 'Clips, screenshots, pics. Keep it clean.' },
      { key: 'memes', name: '😂┃' + caps('memes'),      topic: 'Memes only. Keep it kid-safe.' },
      { key: 'vibes', name: '🎧┃' + caps('vibe-check'), topic: 'What are you listening to rn?' },
      { key: 'yapsesh', name: '🔊 ' + caps('Yap Sesh'), voice: true, perms: [{ who: 'lockedin', allow: VOICE }] }
    ] },
  { key: 'game', name: '🎮 ' + caps('Game Night'), perms: gated('lockedin'),
    channels: [
      { key: 'pullup', name: '🎮┃' + caps('pull-up'), topic: 'Looking for a squad? Drop the game, platform and time.' },
      // each one only shows if you picked that platform in wsg
      { key: 'c_ps',     name: '🟦┃' + caps('playstation'), topic: 'PlayStation squad.', perms: gated('ps') },
      { key: 'c_xbox',   name: '🟩┃' + caps('xbox'),        topic: 'Xbox squad.', perms: gated('xbox') },
      { key: 'c_pc',     name: '🖥️┃' + caps('pc'),          topic: 'PC squad.', perms: gated('pc') },
      { key: 'c_switch', name: '🟥┃' + caps('switch'),      topic: 'Switch squad.', perms: gated('switch') },
      { key: 'c_mobile', name: '📱┃' + caps('mobile'),      topic: 'Mobile squad.', perms: gated('mobile') },
      { key: 'gamevc',  name: '🔊 ' + caps('Game Night'), voice: true, perms: [{ who: 'lockedin', allow: VOICE }] },
      { key: 'chillvc', name: '🔊 ' + caps('Chill'),      voice: true, perms: [{ who: 'lockedin', allow: VOICE }] }
    ] },
  { key: 'zeet', name: '💜 ' + caps('ZeeT Gang'), perms: gated('gang'), // after linking ZeeT
    channels: [
      { key: 'nowplaying', name: '🎧┃' + caps('now-playing'), topic: 'What the ZeeT gang is playing. Link Discord in ZeeT settings to show up here.' },
      { key: 'stonks', name: '📈┃' + caps('stonks'), topic: 'ZSX talk. Not real money, no cap.' },
      { key: 'ideas',  name: '💡┃' + caps('ideas'),  topic: 'Ideas for ZeeT.' },
      { key: 'bugs',   name: '🐛┃' + caps('bugs'),   topic: 'Something broke? Say what you did and what happened.' }
    ] },
  { key: 'dayones', name: '🏆 ' + caps('Day Ones'), perms: gated('dayone'), // given by hand
    channels: [{ key: 'lounge', name: '🏆┃' + caps('day-ones'), topic: 'For the real ones who were here first.' }] },
  { key: 'staff', name: '🛡️ ' + caps('Staff'),
    perms: [{ who: 'everyone', deny: P.VIEW }, { who: 'mod', allow: CHAT }, { who: 'bot', allow: CHAT }],
    channels: [
      { key: 'modchat', name: '🛡️┃' + caps('mod-chat'), topic: 'Mods only.' },
      { key: 'modlog',  name: '📋┃' + caps('mod-log'),  topic: 'AutoMod alerts land here.' }
    ] }
]

export const RULES = [
  '**ZeeT Chat rules**',
  '',
  '1. Be kind. No bullying, harassment, hate or slurs.',
  '2. Keep it clean. No sexual, gory or shocking content. Kids hang out here.',
  '3. No spam, scams, self-promo or random DMs to people you don\'t know.',
  '4. Keep personal info private: no addresses, phone numbers, passwords or other people\'s pics.',
  '5. You must be 13 or older to use Discord.',
  '6. Listen to mods. Breaking rules gets a timeout, a kick or a ban.',
  '7. See something bad? Tell a mod or use Discord\'s Report.',
  '',
  'Read them? Go to wsg and hit **Lock in**.'
].join('\n')
