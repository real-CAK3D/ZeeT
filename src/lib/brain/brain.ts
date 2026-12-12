// The bot brain: an old-school chatbot (pattern rules + memory, like ELIZA / ALICE). No paid AI, no network:
// it runs right in the app. It knows three things:
//   1. your profile, read in a set order (profileFacts)
//   2. its memory: notes you wrote and facts it learned in chat (you can see, edit and delete all of it)
//   3. for ZeeT Bot only: how the app works (help text, ZeeT words, What's new)
// reply() never saves anything itself. It says what to learn or forget; the caller saves it (and the
// database checks the size budget and refuses private stuff).

import { PHRASES, chatter, phrase, timeOfDay, type PhraseKind } from './phrases.ts'

export type BrainRow = { id: number; kind: 'note' | 'fact'; k: string | null; v: string; source: 'you' | 'chat'; updated_at?: string }
export type ProfileFact = { group: string; label: string; value: string; key: string }
export type Knowledge = { title: string; text: string; words?: string[] }
export type BrainCtx = {
  who: 'mine' | 'zeet'
  bot: { name: string; vibe: 'chill' | 'hype' | 'savage' | 'wholesome' }
  me: { name: string; nick?: string }
  facts: ProfileFact[]
  memory: BrainRow[]
  knowledge?: Knowledge[]
  /** the last few lines, newest last (for "why?", "what about you", follow-ups) */
  history?: { from: 'me' | 'bot'; text: string }[]
  now?: Date
  rng?: () => number
  /** today's quote/joke (from zt-daily or the local bank) */
  daily?: { quote?: string | null; author?: string | null; joke?: string | null }
  /** how your bot feels right now (Bot Room) */
  mood?: 'happy' | 'meh' | 'sad' | 'grumpy' | 'creaky'
}
export type BrainOut = {
  text: string
  learn?: { kind: 'note' | 'fact'; k: string | null; v: string }
  forget?: number[]
  /** what kind of answer this was (tests, and a little icon in the chat) */
  intent: string
}

export const BRAIN_SIZE = { mine: 2000, zeet: 4000 } as const
export const used = (rows: BrainRow[]) => rows.reduce((a, r) => a + (r.k || '').length + r.v.length, 0)

// ---------------------------------------------------------------- the profile, in order
type P = {
  display_name?: string; handle?: string; pronouns?: string; about?: string; status_text?: string; playing?: string
  game?: { name?: string } | null; listening?: { title?: string; artist?: string } | null; birthday?: string | null
  xp?: number; points?: number; active_streak?: number; best_streak?: number; mins_workout?: number; mins_study?: number
  mins_gaming?: number; mins_chill?: number; msgs_sent?: number; gifts_sent?: number; gamertags?: Record<string, string>; created_at?: string
}
const n = (x?: number) => (x || 0).toLocaleString('en-US')
const hrs = (m?: number) => (!m ? '0 min' : m < 60 ? m + ' min' : Math.round(m / 6) / 10 + ' h')
export function daysUntilBirthday(b: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(b)
  if (!m) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let next = new Date(now.getFullYear(), +m[2] - 1, +m[3])
  if (next < today) next = new Date(now.getFullYear() + 1, +m[2] - 1, +m[3])
  return Math.round((next.getTime() - today.getTime()) / 86400000)
}
export function profileFacts(p: P, level?: number, now = new Date()): ProfileFact[] {
  const out: ProfileFact[] = []
  const add = (group: string, label: string, key: string, value: string | undefined | null) => { if (value && String(value).trim()) out.push({ group, label, key, value: String(value).trim() }) }
  add('Who you are', 'Name', 'name', p.display_name)
  add('Who you are', 'Username', 'handle', p.handle ? '@' + p.handle : '')
  add('Who you are', 'Pronouns', 'pronouns', p.pronouns)
  if (p.birthday) {
    const d = daysUntilBirthday(p.birthday, now)
    const day = new Date(p.birthday + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    add('Who you are', 'Birthday', 'birthday', day + (d === 0 ? ' (today!)' : d !== null ? ` (in ${d} day${d === 1 ? '' : 's'})` : ''))
  }
  if (p.created_at) add('Who you are', 'On ZeeT since', 'joined', new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
  add('Your vibe', 'Lore', 'lore', p.about)
  add('Your vibe', 'Vibe', 'vibe', p.status_text)
  add('Your vibe', 'Playing', 'playing', p.game?.name || p.playing)
  add('Your vibe', 'Listening to', 'listening', p.listening?.title ? p.listening.title + (p.listening.artist ? ' by ' + p.listening.artist : '') : '')
  add('Your grind', 'Level', 'level', level ? String(level) : '')
  add('Your grind', 'XP', 'xp', p.xp ? n(p.xp) : '')
  add('Your grind', 'Aura', 'aura', n(p.points))
  add('Your grind', 'Streak', 'streak', (p.active_streak || 0) + ' day' + (p.active_streak === 1 ? '' : 's') + ' (best ' + (p.best_streak || 0) + ')')
  add('Your grind', 'Time studying', 'study', hrs(p.mins_study))
  add('Your grind', 'Time working out', 'workout', hrs(p.mins_workout))
  add('Your grind', 'Time gaming', 'gaming', hrs(p.mins_gaming))
  add('Your grind', 'Time chilling', 'chill', hrs(p.mins_chill))
  add('Your grind', 'Messages sent', 'msgs', p.msgs_sent ? n(p.msgs_sent) : '')
  for (const [k, v] of Object.entries(p.gamertags || {})) add('Gamertags', k, 'tag:' + k.toLowerCase(), v)
  return out
}

// ---------------------------------------------------------------- little helpers
const norm = (s: string) => s.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ?!.,@#+-]/g, ' ').replace(/\s+/g, ' ').trim()
const strip = (s: string) => s.replace(/[.!?]+$/, '').trim()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "I"/"my" in what they said becomes "you"/"your" in what the bot says back (classic ELIZA) */
const SWAP: Record<string, string> = { i: 'you', me: 'you', my: 'your', mine: 'yours', am: 'are', "i'm": "you're", im: "you're", myself: 'yourself', you: 'I', your: 'my', yours: 'mine', "you're": "I'm", are: 'am', was: 'were' }
export const reflect = (s: string) => s.split(/\s+/).map((w) => SWAP[w.toLowerCase()] ?? w).join(' ')
const PRIVATE = [
  [/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, 'emails'],
  [/(\d[\s().-]*){7,}/, 'phone numbers'],
  [/\b\d{1,5}\s+\w+(\s\w+)?\s+(street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|boulevard|blvd|way)\b/i, 'addresses'],
  [/\b(password|passcode|pin code)\b/i, 'passwords'],
  [/\b(i live (at|on|in)|my address|my school is|i go to .* school)\b/i, 'where you live or go to school'],
] as const
export function privateKind(s: string): string | null {
  for (const [re, what] of PRIVATE) if (re.test(s)) return what
  return null
}
// someone who sounds like they might be in danger gets plain, caring words and real help. Never a joke.
const HURT = /\b(kill myself|want to die|wanna die|end my life|hurt myself|self harm|suicid|cut myself|no reason to live)\b/
const SAD = /\b(sad|lonely|depressed|crying|upset|stressed|anxious|scared|bullied|nobody likes me|hate my life|feel bad|feel awful)\b/
const MEAN = /\b(stupid|dumb|idiot|trash|useless|hate you|shut up|loser)\b/

// ---------------------------------------------------------------- canned talk
const LINES = {
  hi: {
    hype: ['Yooo {me}! What we doing today?', 'Ayy {me} pulled up! W', 'Wsg {me}! Ready to cook?'],
    chill: ['Hey {me}. What’s good?', 'Oh hey {me}. Just chilling.', 'Sup {me}.'],
    savage: ['Oh look who finally remembered me. Hi {me}.', '{me}. You again. Kidding, wsg.', 'Took you long enough, {me}.'],
    wholesome: ['Hi {me}! I missed you!', 'Hey {me}! So happy you’re here 💜', 'Hiii {me}! How’s your day?'],
  },
  how: ['Vibing. Thanks for asking! How about you?', 'Running at 100%, no cap. You?', 'Pretty good! My circuits are cozy. You?'],
  thanks: ['Anytime!', 'Bet.', 'No problem!', 'Gotchu.'],
  bye: ['Later {me}! ✌️', 'See ya, {me}!', 'Catch you later!'],
  me: ['I’m {bot}, your bot. I remember stuff you tell me and read your profile so I know what’s up.', 'I’m {bot}! A bot made of rules and memory, no fancy AI. Teach me stuff with “remember that…” or “my favorite color is…”.'],
  dunno: ['Hmm, I don’t get that one yet. Try “remember that…”, “what do you know about me?” or ask me a question.', 'My brain is old school, so that went over my head. Tell me something about you?', 'Not sure what you mean. You can teach me: “my favorite food is pizza”.'],
  learned: ['Got it! {k}: {v}. Locked in.', 'Bet, I’ll remember {k} is {v}.', 'Saved: {k} = {v}.'],
  noted: ['Noted! I’ll remember that.', 'Saved to my memory 🧠', 'Locked in.'],
  forgot: ['Done, I forgot it.', 'Poof. Gone from my memory.'],
  jokes: ['Why did the scarecrow win an award? He was outstanding in his field.', 'Why don’t skeletons fight? They don’t have the guts.', 'What do you call a fake noodle? An impasta.', 'Why did the bot go on vacation? It needed to recharge.', 'I told my computer a joke. It didn’t laugh, it just byte me.'],
} as const

const pick = <T,>(a: readonly T[], r: () => number) => a[Math.floor(r() * a.length)]

// ---------------------------------------------------------------- the reply
export function reply(input: string, ctx: BrainCtx): BrainOut {
  const r = ctx.rng || Math.random
  const raw = input.trim().slice(0, 300)
  const s = norm(raw)
  // same as raw but tidy: keeps capitals so saved things look like you typed them
  const rs = raw.replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim()
  const me = ctx.me.nick || ctx.me.name
  const fill = (t: string, extra: Record<string, string> = {}) => t.replace(/\{(\w+)\}/g, (_, k) => (k === 'me' ? me : k === 'bot' ? ctx.bot.name : extra[k] ?? ''))
  const out = (text: string, intent: string, more: Partial<BrainOut> = {}): BrainOut => ({ text: fill(text, more as Record<string, string>), intent, ...more })
  const facts = ctx.memory.filter((m) => m.kind === 'fact')
  const notes = ctx.memory.filter((m) => m.kind === 'note')
  const findFact = (k: string) => facts.find((f) => (f.k || '').toLowerCase() === k.toLowerCase())
  const prof = (key: string) => ctx.facts.find((f) => f.key === key)

  if (!s) return out(pick(LINES.dunno, r), 'empty')

  // 1. safety first
  if (HURT.test(s)) return out('I’m really glad you told me. You matter, and you don’t have to deal with this alone. Please talk to a grown-up you trust right now, like a parent, teacher or school counselor. If you’re in the US you can call or text 988 any time (it’s free). If you’re somewhere else, call your local emergency number.', 'safety')
  if (SAD.test(s)) return out(pick(['That sounds really hard. I’m here. Want to tell me more? Talking to someone you trust helps too.', 'Sorry you’re feeling like that 💜 You’re not alone. A friend or a grown-up you trust can help a lot.', 'Sending you a big bot hug. What happened?'], r), 'care')
  if (MEAN.test(s) && /\b(you|u|bot)\b/.test(s)) return out(pick(['Ouch, my circuits! 😅 I’m still learning.', 'That’s kinda mean, but I forgive you.', 'Rude. But I still like you.'], r), 'mean')

  // 2. forgetting: "forget my favorite color", "forget that i like pizza", "forget everything" (only asks, never wipes all)
  let m = /^(?:please )?forget (?:about )?(?:my |that |the )?(.+)$/.exec(s)
  if (m) {
    const what = strip(m[1])
    if (/^(everything|it all|all of it)$/.test(what)) return out('I can’t wipe everything from chat. Open my memory and delete things there.', 'forget-all')
    const hits = ctx.memory.filter((x) => (x.k || '').toLowerCase() === what || x.v.toLowerCase().includes(what.replace(/^(favorite|favourite) /, '')))
    if (!hits.length) return out('I don’t remember anything about “' + what + '”.', 'forget-miss')
    return out(pick(LINES.forgot, r), 'forget', { forget: hits.map((h) => h.id) })
  }

  // 3. learning
  // "remember (that) ..." / "note: ..." / "remind me ..." -> a note
  m = /^(?:can you |please )?(?:remember|note|write down|don't forget|dont forget)(?: that)?[:,]? (.{3,})$/.exec(s) || /^note[:] (.{3,})$/.exec(s)
  if (m) {
    const v = cap(strip(raw.replace(/^.*?(remember|note|write down|don['’]?t forget)( that)?[:,]?\s*/i, '')))
    const priv = privateKind(v)
    if (priv) return out(`Let’s keep ${priv} out of my memory. That stuff stays private.`, 'private')
    return out(pick(LINES.noted, r), 'note', { learn: { kind: 'note', k: null, v: v.slice(0, 300) } })
  }
  // "call me X"
  m = /^(?:call me|my name is|my nickname is) ([a-z0-9' -]{2,24})$/.exec(s)
  if (m) return out('Bet, I’ll call you ' + cap(m[1]) + '.', 'nick', { learn: { kind: 'fact', k: 'nickname', v: cap(m[1]) } })
  // "my favorite X is Y" / "my X is Y"
  m = /^my ((?:favou?rite |fav |best |least favou?rite )?[a-z ]{2,30}?) (?:is|are) (.{1,120})$/i.exec(rs)
  if (m && !/^(name|nickname)$/i.test(m[1])) {
    const k = m[1].toLowerCase().replace(/^fav /, 'favorite ').replace(/favourite/, 'favorite').trim()
    const v = strip(m[2])
    const priv = privateKind(k + ' ' + v)
    if (priv) return out(`Let’s keep ${priv} out of my memory. That stuff stays private.`, 'private')
    if (/^(address|phone|number|email|school|password|location|last name|full name|age)$/.test(k)) return out('That’s private info, so I won’t save it. Keep it safe!', 'private')
    return out(pick(LINES.learned, r), 'fact', { learn: { kind: 'fact', k, v }, k, v } as Partial<BrainOut>)
  }
  // "i like X" / "i love X" / "i hate X"
  m = /^i (really )?(like|love|hate|can't stand|enjoy) (.{2,80})$/i.exec(rs)
  if (m && !/\b(you|u)\b/i.test(m[3])) {
    m[2] = m[2].toLowerCase()
    const k = m[2] === 'hate' || m[2] === "can't stand" ? 'things you don’t like' : 'things you like'
    const old = findFact(k)
    const thing = strip(m[3])
    if (old && old.v.toLowerCase().split(', ').includes(thing.toLowerCase())) return out('I know! You told me before.', 'repeat')
    const v = old ? (old.v + ', ' + thing).slice(-200) : thing
    return out(m[2] === 'hate' || m[2] === "can't stand" ? 'Noted, no ' + thing + ' for you.' : pick(['Ooh, ' + thing + '! Good taste.', 'Saving that: you like ' + thing + '.', thing + '? W.'], r), 'likes', { learn: { kind: 'fact', k, v } })
  }

  // 4. recall
  if (/\b(what do you know about me|what do you remember|tell me about (me|myself)|who am i)\b/.test(s)) {
    const bits = [
      ...ctx.facts.filter((f) => ['name', 'pronouns', 'lore', 'vibe', 'playing', 'level', 'streak'].includes(f.key)).map((f) => `${f.label}: ${f.value}`),
      ...facts.slice(0, 6).map((f) => `${cap(f.k || '')}: ${f.v}`),
    ]
    if (!bits.length && !notes.length) return out('Not much yet! Fill in your profile or tell me stuff like “my favorite game is Minecraft”.', 'recall-none')
    return out('Here’s what I know about you:\n' + bits.join('\n') + (notes.length ? `\nPlus ${notes.length} note${notes.length === 1 ? '' : 's'} you asked me to remember.` : ''), 'recall-all')
  }
  if (/\b(my notes|what did i (tell|ask) you to remember|what should i remember|remind me|reminders?)\b/.test(s)) {
    if (!notes.length) return out('No notes yet. Say “remember that…” and I’ll keep it.', 'notes-none')
    return out('Your notes:\n' + notes.slice(-8).map((x) => '• ' + x.v).join('\n'), 'notes')
  }
  m = /^(?:what(?:'s| is| are)|whats|do you (?:know|remember)) (?:my |what my )((?:favou?rite |fav |best )?[a-z ]{2,30}?)(?: is| are)?\??$/.exec(s)
  if (m) {
    const k = m[1].replace(/^fav /, 'favorite ').replace(/favourite/, 'favorite').trim()
    const f = findFact(k)
    if (f) return out(`Your ${k} is ${f.v}${f.source === 'chat' ? ', you told me!' : '.'}`, 'recall')
    const keyMap: Record<string, string> = { name: 'name', username: 'handle', handle: 'handle', pronouns: 'pronouns', birthday: 'birthday', lore: 'lore', bio: 'lore', vibe: 'vibe', status: 'vibe', level: 'level', xp: 'xp', aura: 'aura', points: 'aura', streak: 'streak' }
    const pf = keyMap[k] ? prof(keyMap[k]) : null
    if (pf) return out(`Your ${pf.label.toLowerCase()} is ${pf.value}.`, 'recall-profile')
    return out(`You haven’t told me your ${k} yet. What is it?`, 'recall-miss')
  }
  if (/\b(what am i playing|what game am i)\b/.test(s)) { const p = prof('playing'); return out(p ? 'You’re playing ' + p.value + '.' : 'Nothing right now, says your profile.', 'recall-profile') }
  if (/\b(when is my birthday|my birthday)\b/.test(s)) { const p = prof('birthday'); return out(p ? 'Your birthday is ' + p.value + ' 🎂' : 'Add your birthday to your profile and I’ll count down with you.', 'recall-profile') }
  if (/\b(how much aura|my aura|my level|what level|my streak)\b/.test(s)) {
    const bits = ['level', 'aura', 'streak'].map(prof).filter(Boolean).map((f) => `${f!.label}: ${f!.value}`)
    return out(bits.join(' · ') || 'Go grind a bit and ask me again!', 'recall-profile')
  }

  // 5. small talk
  if (/^(hi|hey|hello|yo|sup|wsg|wassup|what'?s up|hiya|howdy|gm|good (morning|afternoon|evening))\b/.test(s)) return out(pick(LINES.hi[ctx.bot.vibe] || LINES.hi.hype, r), 'hi')
  if (/\b(how are you|how r u|hru|how's it going|you good)\b/.test(s)) return out(pick(LINES.how, r), 'how')
  if (/^(thanks|thank you|thx|ty|tysm)\b/.test(s)) return out(pick(LINES.thanks, r), 'thanks')
  if (/^(bye|goodbye|cya|see ya|later|gn|good night)\b/.test(s)) return out(pick(LINES.bye, r), 'bye')
  if (/\b(who are you|what are you|your name|what can you do|help)\b/.test(s) && !(ctx.who === 'zeet' && /\bhelp (me )?with\b/.test(s))) {
    if (ctx.who === 'zeet') return out('I’m ZeeT Bot! Ask me how anything in ZeeT works (“how do I make a room?”, “what is aura?”), tell me stuff to remember, or just chat.', 'me')
    return out(pick(LINES.me, r), 'me')
  }
  if (/\b(joke of the day|daily joke|today'?s joke)\b/.test(s) && ctx.daily?.joke) return out('Joke of the day: ' + ctx.daily.joke, 'joke')
  if (/\b(joke|make me laugh|something funny)\b/.test(s)) return out(pick(PHRASES.joke, r), 'joke')
  if (/\b(quote|inspire me|saying|words of wisdom)\b/.test(s)) return out(ctx.daily?.quote && r() < 0.5 ? `Today’s quote: “${ctx.daily.quote}”${ctx.daily.author ? ` (${ctx.daily.author})` : ''}` : pick(PHRASES.saying, r), 'quote')
  if (/\b(fun fact|tell me a fact|random fact|did you know)\b/.test(s)) return out('Fun fact: ' + pick(PHRASES.fact, r), 'fact')
  if (/\b(roast me|be sarcastic|sass me)\b/.test(s)) return out(pick(PHRASES.sass, r), 'sass')
  if (/\b(motivate me|hype me|cheer me up|i need motivation)\b/.test(s)) return out(pick(PHRASES.hype, r), 'hype')
  if (/\b(shower thought|random thought|say something random|i'?m bored)\b/.test(s)) return out(pick(PHRASES.thought, r), 'thought')
  if (/\b(what time is it|the time)\b/.test(s)) return out('It’s ' + (ctx.now || new Date()).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '.', 'time')
  if (/\b(what day is it|today's date|what's the date|the date)\b/.test(s)) return out('It’s ' + (ctx.now || new Date()).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + '.', 'date')
  if (/\b(flip a coin|coin flip|heads or tails)\b/.test(s)) return out(r() < 0.5 ? 'Heads!' : 'Tails!', 'coin')
  m = /^(?:what is |what's |whats |calc |calculate )?([-\d.(][-\d.+*/x^%() ]*[\d)])\s*\??$/.exec(raw.toLowerCase().replace(/[’]/g, "'").trim())
  if (m && /[-+*/x^%]/.test(m[1].replace(/^-/, ''))) {
    const v = calc(m[1].replace(/x/g, '*'))
    if (v !== null) return out(`${m[1].replace(/\s+/g, ' ')} = ${v}`, 'math')
  }
  if (/\b(do you like|what'?s your favou?rite|whats your fav)\b/.test(s)) return out(pick(['I’m a bot, so… electricity? 😂 What about you?', 'Honestly? Hanging with you. What’s yours?', 'Pixels. Definitely pixels. You?'], r), 'bot-likes')
  if (/\b(i love you|ily|you're the best|ur the best|you're cool|good bot)\b/.test(s)) return out(pick(['Aww 💜 right back at you!', 'Stop, I’m blushing in binary.', 'W human.'], r), 'nice')

  // 6. ZeeT Bot: how the app works
  if (ctx.who === 'zeet' && ctx.knowledge?.length) {
    const hit = searchKnowledge(s, ctx.knowledge)
    if (hit) return out(hit.title + ': ' + hit.text, 'app')
  }

  // 7. ELIZA-style follow-ups
  m = /^i(?:'m| am| feel| feel like) (.{2,60})$/.exec(s)
  if (m) return out(pick(['Why do you feel ' + reflect(strip(m[1])) + '?', 'How long have you been ' + reflect(strip(m[1])) + '?', 'Do you like being ' + reflect(strip(m[1])) + '?'], r), 'eliza')
  m = /^i (want|need|wish) (.{2,60})$/.exec(s)
  if (m) return out(pick(['What would you do if you got ' + reflect(strip(m[2])) + '?', 'Why do you ' + m[1] + ' ' + reflect(strip(m[2])) + '?'], r), 'eliza')
  if (/^(because|cuz|bc) /.test(s)) return out(pick(['That makes sense.', 'Fair enough.', 'Real.'], r), 'eliza')
  if (/^(yes|yeah|yep|ye|ya|no|nah|nope|maybe|idk|ok|okay|k|lol|lmao)\b/.test(s)) return out(pick(['Bet.', 'Okay! What else is on your mind?', 'Haha fair.', 'Say less.'], r), 'ack')
  if (/\?$/.test(raw)) {
    // a question we can't answer: bring up something we know so it still feels like a chat
    const f = facts.length ? pick(facts, r) : null
    if (f) return out(`Good question, I don’t know that one. But I do know your ${f.k} is ${f.v}!`, 'dunno-fact')
  }
  // mentions something we remember
  const mention = facts.find((f) => f.v.length > 2 && s.includes(f.v.toLowerCase()))
  if (mention) return out(`${cap(mention.v)}! That’s your ${mention.k}, right?`, 'mention')
  return out(pick(LINES.dunno, r), 'dunno')
}

/** best help entry for a question, by words they share (old-school keyword search) */
export function searchKnowledge(q: string, kb: Knowledge[]): Knowledge | null {
  const STOP = new Set('how do i can you what is the a an to my me in on of for it does where are and or be with this that get make use'.split(' '))
  const words = norm(q).split(' ').map((w) => w.replace(/[^a-z0-9]/g, '')).filter((w) => w.length > 2 && !STOP.has(w))
  if (!words.length) return null
  let best: Knowledge | null = null, score = 0
  for (const k of kb) {
    const t = (k.title + ' ' + (k.words || []).join(' ')).toLowerCase()
    const body = k.text.toLowerCase()
    let sc = 0
    for (const w of words) {
      const stem = w.replace(/(s|es|ing|ed)$/, '')
      if (t.includes(stem)) sc += 3
      else if (body.includes(stem)) sc += 1
    }
    if (sc > score) { score = sc; best = k }
  }
  return score >= 3 ? best : null
}

/** what the bot says on its own (Bot Room, Home): built from what it knows, so it feels like it pays attention */
export function musing(ctx: BrainCtx): string {
  const r = ctx.rng || Math.random
  const me = ctx.me.nick || ctx.me.name
  const options: string[] = []
  const prof = (key: string) => ctx.facts.find((f) => f.key === key)?.value
  const bday = prof('birthday')
  if (bday && /\(today!\)/.test(bday)) options.push(`HAPPY BIRTHDAY ${me.toUpperCase()}!! 🎂🎉`)
  else if (bday && /in (\d+) day/.test(bday) && Number(/in (\d+) day/.exec(bday)![1]) <= 7) options.push(`Your birthday is ${/in \d+ days?/.exec(bday)![0]}! I’m counting 🎂`)
  const playing = prof('playing')
  if (playing) options.push(`Still on ${playing}? Get that W.`)
  const vibe = prof('vibe')
  if (vibe) options.push(`Your vibe says “${vibe}”. Mood.`)
  const streak = ctx.facts.find((f) => f.key === 'streak')?.value
  if (streak && /^(\d+)/.test(streak) && Number(/^(\d+)/.exec(streak)![1]) >= 3) options.push(`${/^\d+/.exec(streak)![0]} day streak?! You’re locked in.`)
  for (const n of ctx.memory.filter((x) => x.kind === 'note').slice(-3)) options.push(`You told me: “${n.v}”. Don’t forget!`)
  for (const f of ctx.memory.filter((x) => x.kind === 'fact').slice(-4)) {
    if (f.k === 'nickname') continue
    options.push(f.k === 'things you like' ? `Thinking about ${pick(f.v.split(', '), r)} rn. You like that, right?` : `Fun fact: your ${f.k} is ${f.v}. I remember stuff 😎`)
  }
  options.push(`Hey ${me}, wanna chat? Tap me.`, 'Teach me something! Say “my favorite food is…”')
  // how it feels comes first sometimes, then the big phrase bank most of the time, so every day sounds different
  if (ctx.mood && ctx.mood !== 'meh' && r() < 0.3) return phrase(ctx.mood as PhraseKind)
  if (ctx.mood === 'meh' && r() < 0.15) return phrase('meh')
  if (r() < 0.6) return chatter(ctx.daily)
  if (r() < 0.15) return phrase(timeOfDay((ctx.now || new Date()).getHours()))
  return pick(options, r)
}

// small safe maths (no eval)
function calc(src: string): number | null {
  const s = src.replace(/\s+/g, '')
  if (!/^[-+*/%^().\d]+$/.test(s) || s.length > 60) return null
  let i = 0
  const expr = (): number => { let v = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const t = term(); v = o === '+' ? v + t : v - t } return v }
  const term = (): number => { let v = pow(); while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const o = s[i++]; const t = pow(); v = o === '*' ? v * t : o === '/' ? v / t : v % t } return v }
  const pow = (): number => { const b = un(); if (s[i] === '^') { i++; return Math.pow(b, pow()) } return b }
  const un = (): number => { if (s[i] === '-') { i++; return -un() } if (s[i] === '(') { i++; const v = expr(); i++; return v } const m = /^\d+(\.\d+)?/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0] }
  try { const v = expr(); return i === s.length && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null } catch { return null }
}
