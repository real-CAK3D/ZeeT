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
  TIMEOUT: 1n << 40n, BAN: 1n << 2n, MANAGE_CHANNELS: 1n << 4n, MANAGE_GUILD: 1n << 5n, MANAGE_ROLES: 1n << 28n,
  MANAGE_NICK: 1n << 27n, EVENTS: 1n << 33n, CREATE_EVENTS: 1n << 44n, PIN: 1n << 51n, POLLS: 1n << 49n
}

// roles, top to bottom (all sit under ZeeTBot's own role)
export const ROLES = {
  owner:   { name: '👑 ' + caps('Owner'),        color: 0xf5c542, hoist: true,  perms: 0n },
  admin:   { name: '🔧 ' + caps('Admin'),        color: 0xff5c5c, hoist: true,
             perms: P.KICK | P.BAN | P.AUDIT | P.MANAGE_MESSAGES | P.MANAGE_THREADS | P.TIMEOUT | P.MUTE | P.DEAFEN | P.MOVE |
                    P.MANAGE_CHANNELS | P.MANAGE_GUILD | P.MANAGE_ROLES | P.MANAGE_NICK | P.EVENTS | P.CREATE_EVENTS | P.PIN },
  mod:     { name: '🛡️ ' + caps('Mod'),          color: 0x3ba7ff, hoist: true,
             perms: P.KICK | P.AUDIT | P.MANAGE_MESSAGES | P.MANAGE_THREADS | P.TIMEOUT | P.MUTE | P.DEAFEN | P.MOVE },
  promoter: { name: '📣 ' + caps('Promoter'),    color: 0x4aa8ff, hoist: true,  perms: 0n }, // 10 real invites (promotion rewards)
  booster: { name: '🚀 ' + caps('Booster'),      color: 0xff73fa, hoist: true,  perms: 0n }, // the bot gives it to anyone boosting
  beta:    { name: '🧪 ' + caps('Beta Tester'),  color: 0x2ee6c5, hoist: true,  perms: 0n }, // /beta join, or given by hand
  dayone:  { name: '🏆 ' + caps('Day One'),      color: 0xff7ad9, hoist: true,  perms: 0n },
  // Linked Roles: Discord gives these itself after checking ZeeT (the "ZeeT level" link is set in Server Settings > Roles > Links)
  lvl50:   { name: '💎 ' + caps('Level 50'),     color: 0x7df9ff, perms: 0n },
  lvl25:   { name: '🔥 ' + caps('Level 25'),     color: 0xff8c42, perms: 0n },
  lvl10:   { name: '⭐ ' + caps('Level 10'),     color: 0xffd166, perms: 0n },
  gang:    { name: '💜 ' + caps('ZeeT Gang'),    color: 0xa970ff, hoist: true,  perms: 0n },
  // from onboarding ("What are you here for?"): unlock The Hang / Game Night
  yapper:  { name: '💬 ' + caps('Yapper'),       color: 0x5dade2, perms: 0n },
  gamer:   { name: '🎮 ' + caps('Gamer'),        color: 0x57f287, perms: 0n },
  ps:      { name: '🎮 ' + caps('PlayStation'),  color: 0x2e6db4, perms: 0n },
  xbox:    { name: '🎮 ' + caps('Xbox'),         color: 0x107c10, perms: 0n },
  pc:      { name: '🖥️ ' + caps('PC'),           color: 0x9aa4b1, perms: 0n },
  switch:  { name: '🎮 ' + caps('Switch'),       color: 0xe60012, perms: 0n },
  mobile:  { name: '📱 ' + caps('Mobile'),       color: 0xf0b232, perms: 0n },
  pingdrops:{ name: '🔔 ' + caps('Drops'),  color: 0, perms: 0n },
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
  ...[role].flat().map((r) => ({ who: r, allow: extra })),
  { who: 'admin', allow: CHAT | VOICE },
  { who: 'mod', allow: CHAT },
  { who: 'bot', allow: CHAT }
]
// read and react only (the bot posts)
const readOnly = (roles) => [{ who: 'everyone', deny: P.VIEW }, ...roles.map((r) => ({ who: r, allow: READ, deny: P.SEND | P.PUBLIC_THREADS })), { who: 'admin', allow: CHAT }, { who: 'mod', allow: CHAT }, { who: 'bot', allow: CHAT | P.POLLS }]
const MEMBERS = ['yapper', 'gamer']

export const CATEGORIES = [
  // the 7 channels everyone sees (Discord onboarding's default channels). Read-only unless chat: true
  { key: 'spawn', name: '🌱 ' + caps('Spawn Point'),
    perms: [{ who: 'everyone', allow: READ, deny: P.SEND | P.PUBLIC_THREADS }, { who: 'mod', allow: CHAT }, { who: 'bot', allow: CHAT }],
    channels: [
      { key: 'wsg',     name: '👋┃' + caps('wsg'),       chat: true, topic: 'Say wsg! Then pick what you\'re into in Channels & Roles to unlock the rest of the server.' },
      { key: 'welcome', name: '🎉┃' + caps('welcome'),   chat: true, topic: 'Everyone who pulls up lands here. Show them love.' },
      { key: 'rules',   name: '📜┃' + caps('rules'),     topic: 'Server rules. Breaking them gets you timed out or banned.' },
      { key: 'about',   name: '💜┃' + caps('about-zeet'), topic: 'What ZeeT is and how to get it.' },
      { key: 'drops',   name: '📢┃' + caps('updates'),   was: '📢┃' + caps('drops'), topic: 'ZeeT news and new versions. Pick Drops in Channels & Roles to get pinged.' },
      { key: 'changelog', name: '📋┃' + caps('changelog'), topic: 'Every ZeeT version and what changed.' },
      { key: 'ask',     name: '🤖┃' + caps('ask-zeet-bot'), chat: true, topic: 'Ask ZeeT Bot anything. It\'s an AI running on ZeeT\'s own server: kid-safe, can be wrong, and it doesn\'t save your messages (it remembers your last 3 questions until it restarts). Never share personal info.' }
    ] },
  // unlocked by onboarding: Yapper → The Hang, Gamer → Game Night, platform → squad channel
  { key: 'hang', name: '💬 ' + caps('The Hang'), perms: gated('yapper', CHAT | VOICE),
    channels: [
      { key: 'yap',   name: '💬┃' + caps('yap'),        topic: 'General chat. Be cool.' },
      { key: 'clips', name: '🎬┃' + caps('clips-n-pics'), topic: 'Clips, screenshots, pics. Keep it clean.' },
      { key: 'memes', name: '😂┃' + caps('memes'),      topic: 'Memes only. Keep it kid-safe.' },
      { key: 'vibes', name: '🎧┃' + caps('vibe-check'), topic: 'What are you listening to rn?' },
      { key: 'yapsesh', name: '🔊 ' + caps('Yap Sesh'), voice: true }
    ] },
  { key: 'game', name: '🎮 ' + caps('Game Night'), perms: gated('gamer', CHAT | VOICE),
    channels: [
      { key: 'pullup', name: '🎮┃' + caps('pull-up'), topic: 'Looking for a squad? Drop the game, platform and time.' },
      // each one only shows if you picked that platform (onboarding, or Channels & Roles)
      { key: 'c_ps',     name: '🟦┃' + caps('playstation'), topic: 'PlayStation squad.', perms: gated('ps') },
      { key: 'c_xbox',   name: '🟩┃' + caps('xbox'),        topic: 'Xbox squad.', perms: gated('xbox') },
      { key: 'c_pc',     name: '🖥️┃' + caps('pc'),          topic: 'PC squad.', perms: gated('pc') },
      { key: 'c_switch', name: '🟥┃' + caps('switch'),      topic: 'Switch squad.', perms: gated('switch') },
      { key: 'c_mobile', name: '📱┃' + caps('mobile'),      topic: 'Mobile squad.', perms: gated('mobile') },
      { key: 'gamevc',  name: '🔊 ' + caps('Game Night'), voice: true },
      { key: 'chillvc', name: '🔊 ' + caps('Chill'),      voice: true }
    ] },
  // shared by everyone who picked Yapper or Gamer
  { key: 'club', name: '🎲 ' + caps('The Club'), perms: gated(MEMBERS, CHAT | VOICE),
    channels: [
      { key: 'games', name: '🎲┃' + caps('games'), topic: 'Weekly games: /checkin /trivia /scramble /rps /8ball, one go each every 7 days. Linked to ZeeT? They drop Aura in the app.',
        intro: { title: '🎲 How games work', description: [
          '`/checkin` · `/trivia` · `/scramble` · `/rps` · `/8ball`: **one go each every 7 days**',
          '`/rank` · `/leaderboard` any time',
          '',
          '✨ **Linked to ZeeT?** (`/link`) Your weekly games drop **Aura** in the app: check-in 120, trivia or scramble win 150, rps win 100.',
          '🏆 **W\'s** put you on the 🏆 leaderboard.',
          '📅 **Events** (top of the channel list) happen in the ZeeT app. They show up there too.',
          '',
          'Discord is the quick stop. The real hangout, games and leveling up are in the ZeeT app.'].join('\n') } },
      { key: 'live', name: '🔴┃' + caps('live-rooms'), topic: 'ZeeT rooms that are live rn and open to everyone here. Tap Pull up to join in the app. Owners: Room → Settings → Show in ZeeT Chat.', perms: readOnly(MEMBERS) },
      { key: 'board', name: '🏆┃' + caps('leaderboard'), topic: 'Top 10 by W\'s from /trivia, /scramble and /rps. Updates by itself.', perms: readOnly(MEMBERS) },
      { key: 'polls', name: '📊┃' + caps('polls'), topic: 'Vote on stuff. New poll every few days.', perms: readOnly(MEMBERS) },
      { key: 'suggest', name: '💡┃' + caps('suggestions'), forum: true,
        topic: 'One idea per post. Give it a clear title, pick a tag, and upvote ideas you like with 👍. Mods tag what gets planned or shipped.',
        tags: [['ZeeT app', '📱'], ['Discord', '💬'], ['Games', '🎮'], ['Planned', '🗓️'], ['Shipped', '✅']] },
      { key: 'bugreports', name: '🐞┃' + caps('bug-reports'), forum: true,
        topic: 'Something broke in ZeeT? One post per bug: what you did, what happened, your phone/browser. It goes straight to the ZeeT team, and bugs reported in the app show up here too.',
        tags: [['Bug', '🐞'], ['Looks off', '🎨'], ['Fixed', '✅']] }
    ] },
  { key: 'beta', name: '🧪 ' + caps('Beta Lab'), perms: gated('beta'),
    channels: [
      { key: 'betanews', name: '📣┃' + caps('beta-news'), topic: 'What to test this week. Beta builds can break, no cap.', perms: readOnly(['beta']),
        intro: { title: '🧪 Welcome to the Beta Lab', description: [
          'This is the crew testing the ZeeT Android app before it hits the Play Store. Chat with each other and with us here.',
          '',
          '🐞 **Bugs** → one post per bug in beta-bugs: what you did, what happened, your phone/browser.',
          '📝 **Feedback** → beta-feedback: what\'s fire, what\'s mid, what\'s confusing.',
          '🧪 **Chat** → beta-chat · 🔊 **Beta Test** voice for test sessions.',
          '',
          'Beta stuff can break or change. Keep the app installed for the whole test (Google needs at least 14 days). Don\'t post screenshots of unreleased stuff outside the Lab.'].join('\n') } },
      { key: 'betachat', name: '🧪┃' + caps('beta-chat'), topic: 'Talk with the other testers.' },
      { key: 'betabugs', name: '🐞┃' + caps('beta-bugs'), forum: true,
        topic: 'One bug per post: what you did, what happened, what you expected, your phone/browser. Screenshots help.',
        tags: [['Bug', '🐞'], ['Crash', '💥'], ['Looks off', '🎨'], ['Fixed', '✅']] },
      { key: 'betafeedback', name: '📝┃' + caps('beta-feedback'), forum: true,
        topic: 'How does the new stuff feel? What\'s fire, what\'s mid?',
        tags: [['Fire', '🔥'], ['Mid', '😐'], ['Confusing', '❓']] },
      { key: 'betavc', name: '🔊 ' + caps('Beta Test'), voice: true }
    ] },
  { key: 'zeet', name: '💜 ' + caps('ZeeT Gang'), perms: gated('gang'), // after linking ZeeT
    channels: [
      { key: 'nowplaying', name: '🎧┃' + caps('now-playing'), topic: 'What the ZeeT gang is playing. Link Discord in ZeeT settings to show up here.' },
      { key: 'stonks', name: '📈┃' + caps('stonks'), topic: 'ZSX talk. Not real money, no cap.' },
    ] },
  { key: 'dayones', name: '🏆 ' + caps('Day Ones'), perms: gated('dayone'), // given by hand
    channels: [
      { key: 'lounge', name: '🏆┃' + caps('day-ones'), topic: 'For the real ones who were here first.' },
      { key: 'boostlounge', name: '🚀┃' + caps('booster-lounge'), topic: 'Thank you for boosting ZeeT Chat 💖 Boosters hang here.', perms: gated(['booster', 'dayone']) }
    ] },
  { key: 'staff', name: '🛡️ ' + caps('Staff'),
    perms: [{ who: 'everyone', deny: P.VIEW }, { who: 'admin', allow: CHAT | VOICE }, { who: 'mod', allow: CHAT }, { who: 'bot', allow: CHAT }],
    channels: [
      { key: 'admin', name: '🔧┃' + caps('admin'), topic: 'Admins only.', perms: [{ who: 'everyone', deny: P.VIEW }, { who: 'admin', allow: CHAT }, { who: 'bot', allow: CHAT }] },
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
  'Change what you play on or your pings any time in **Channels & Roles** (top of the channel list).'
].join('\n')
