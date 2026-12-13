// What the ❓ help mode says about each part of the app.
// Keys are data-help ids, or the aria-label / title of a button (so call controls need no extra markup).
export type HelpEntry = { title: string; text: string }

export const HELP: Record<string, HelpEntry> = {
  'bot-key': { title: 'Bot Room key', text: 'Opens the door to your own bot’s room and wakes up your very own bot. It goes on sale here after your first full day on ZeeT.' },
  // navigation
  'nav-home': { title: 'Home', text: 'Your starting place: your level and streak, who is online, live rooms and what is coming up.' },
  'nav-rooms': { title: 'Rooms', text: 'Your hangout rooms and groups. A room is a place to video or voice chat. Make one for studying, working out, gaming or chilling.' },
  'nav-chats': { title: 'Chats', text: 'Private messages with your gang. Your chats live on your devices, and a safety copy is kept for 90 days.' },
  'nav-board': { title: 'Board', text: 'A shared wall for posts, polls and plans that everyone in your groups can see.' },
  'nav-friends': { title: 'Gang', text: 'Add friends to your gang with their code or QR, see gang requests, and share your own code.' },
  'nav-progress': { title: 'Grind & side quests', text: 'Your level, badges, streak and the side quests that earn you XP and aura. Glow up here.' },
  'nav-shop': { title: 'Swag shop', text: 'Spend aura on name colors, avatar frames, effects and titles so your drip stands out. The Drip market is in here too.' },
  'shop-mode': { title: 'Drip or the market', text: 'Switch between the Swag shop and the Drip market, where limited numbered badges are bought and sold for aura.' },
  'vote-badges': { title: 'Vote badges', text: 'Vote a fun badge (Goated, Certified Yapper…) onto this person. When enough people vote for the same one, they get it.' },
  report: { title: 'Report', text: 'Tell the ZeeT staff about harassment, racism, threats or anything else against the rules. They never see who reported them. Follow it in Settings → Support.' },
  'flip-card': { title: 'Flip the card', text: 'Turns the profile card over. The back has their stats, gamertags, socials, badges and gifts.' },
  'nav-admin': { title: 'Admin', text: 'For staff: app stats, roles, reports and app settings. Only people with a staff role see this.' },
  inbox: { title: 'Inbox', text: 'Everything that happened while you were away: gang requests, badges, gifts, replies, prizes, events and news about your ideas.' },
  'nav-settings': { title: 'Settings', text: 'Your profile, account and password, look and feel, camera and mic, alerts and privacy.' },

  // home
  hero: { title: 'Your card', text: 'Your level, daily streak and aura. Hang out in rooms to earn XP. Workouts earn 2× and studying 1.5×. Come back every day to stay locked in 🔥.' },
  'your-bot': { title: 'Your bot', text: 'Shows up once you unlock your own bot. Jump into its Bot Room, open its commands, or grab commands other people shared on the command board.' },
  np: { title: 'Now playing', text: 'Show your gang what game you are playing or what music you are listening to. You can link Spotify, Steam or Discord so it updates by itself.' },
  'new-room': { title: 'New room', text: 'Make a new hangout room. Pick a mode (study, workout, gaming or chill), then pull up with the gang by sharing the code or QR.' },
  'join-code': { title: 'Join with a code', text: 'Type the 6-letter room code a friend gave you to jump into their room.' },
  'scan-qr': { title: 'Scan a QR', text: 'Point your camera at a ZeeT QR code to join a room, add someone to your gang or join a group.' },
  'add-friend': { title: 'Add to gang', text: 'Opens the Gang page where you can type a gang code or show your own.' },
  around: { title: "Who's around", text: 'Your gang members who are online right now, and which room they are in. Tap 👉 to nudge someone, or Join to drop into their room.' },

  // help itself
  help: { title: 'Help mode', text: 'Turn this on and tap anything to learn what it does. Tap ❓ again (or press Esc) to go back to normal.' },

  // call controls (matched by their aria-label / title)
  'Toggle mic': { title: 'Microphone', text: 'Mute or unmute yourself. Shortcut: M. You can also hold Space to talk while muted.' },
  'Toggle camera': { title: 'Camera', text: 'Turn your camera on or off. Shortcut: V.' },
  'Share screen': { title: 'Share screen', text: 'Show your screen, a window or a tab to everyone in the room. Shortcut: S.' },
  'Raise hand': { title: 'Raise hand', text: 'Let everyone know you want to talk. Shortcut: H.' },
  React: { title: 'Reactions', text: 'Send a quick emoji that floats up on everyone’s screen. Shortcuts: 1–6.' },
  Chat: { title: 'Room chat', text: 'Text chat for everyone in this room. Send photos and links too. Shortcut: C.' },
  Activities: { title: 'Activities', text: 'Things to do together: timers, watch videos together, games, workouts and study sessions.' },
  People: { title: 'People', text: 'Everyone in the room. Room mods can mute or remove people from here.' },
  More: { title: 'More options', text: 'Recording, backgrounds, layouts, captions, room settings and more.' },
  Leave: { title: 'Leave', text: 'Leave the room. Shortcut: L. The room stays open for everyone else.' },
  'Hold to talk': { title: 'Push to talk', text: 'Hold this button (or Space) to talk while you are muted.' },
  'Switch layout': { title: 'Layout', text: 'Switch between seeing everyone in a grid and a big view of whoever is talking.' },
  'Panic: hide everything (Esc Esc)': { title: 'Panic button', text: 'Instantly hides your camera, mutes you and covers the screen. Press Esc twice to do it fast.' },
  'Full screen': { title: 'Full screen', text: 'Make this video fill your screen.' },
  'Mute them': { title: 'Mute them', text: 'Room mods can mute someone who is being too loud.' },
  Nudge: { title: 'Nudge', text: 'Send someone in your gang a little buzz to get their attention.' },
  Settings: { title: 'Settings', text: 'Your profile, account and password, look and feel, camera and mic, alerts and privacy.' },
  Back: { title: 'Back', text: 'Go back to the previous screen.' },
  'View profile': { title: 'Profile', text: 'Tap a picture to see that person’s profile card: their badges, level, now playing and more.' }
}

/** best help for an element: its data-help id, else its label */
export function helpFor(el: Element): HelpEntry | null {
  const host = el.closest('[data-help]')
  if (host) {
    const e = HELP[host.getAttribute('data-help')!]
    if (e) return e
  }
  const ctl = el.closest('button, a, input, select, textarea, label, [role="button"], [role="switch"]')
  if (!ctl) return null
  const label = ctl.getAttribute('aria-label') || ctl.getAttribute('title') || ''
  if (label && HELP[label]) return HELP[label]
  const text = (label || (ctl as HTMLElement).innerText || (ctl as HTMLInputElement).placeholder || '').replace(/\s+/g, ' ').trim()
  if (!text) return null
  const kind = ctl.matches('input, textarea') ? 'box' : ctl.matches('select') ? 'menu' : ctl.matches('[role="switch"]') ? 'switch' : ctl.matches('a') ? 'link' : 'button'
  const short = text.length > 60 ? text.slice(0, 57) + '…' : text
  const what =
    kind === 'box' ? `Type here: “${short}”.` : kind === 'menu' ? `Pick an option: “${short}”.` : kind === 'switch' ? `Turns “${short}” on or off.` : kind === 'link' ? `Opens “${short}”.` : `Tapping this does “${short}”.`
  return { title: short, text: what }
}
