// ZeeTScript (ZTS): the safe little language ZeeT bots are written in.
// Text with {blocks} in it, like Carl-bot's TagScript. It can't touch the network, the page or anyone's account:
// it only builds a reply card (text, buttons, a menu, a form, a poll) and reads/writes the bot's own memory.
// This file has no imports so the same code runs in the app (Studio previews) and on the server (zt-bot).

export const ZTS_VERSION = '1.0'

// ---------------------------------------------------------------- types
export type ZtsPerson = { id: string; name: string; handle?: string }
export type ZtsOptionType = 'text' | 'word' | 'number' | 'person' | 'choice' | 'yesno'
export type ZtsOption = { name: string; type: ZtsOptionType; required: boolean; choices?: string[]; about?: string }
export type ZtsWho = 'everyone' | 'members' | 'mods' | 'admins' | 'roomowner' | 'owner'
export type ZtsMeta = {
  about: string
  options: ZtsOption[]
  cooldown?: string
  who: ZtsWho
  reply: 'everyone' | 'only-me'
  theme?: string
  icon?: string
  aliases: string[]
  triggers: string[]
  match: 'word' | 'start' | 'exact' | 'anywhere'
}
export type ZtsFile = { path: string; body: string }
export type ZtsButton = { label: string; style: 'purple' | 'green' | 'red' | 'gray' | 'blue'; file: string; data: string }
export type ZtsMenu = { placeholder: string; options: string[]; file: string }
export type ZtsAsk = { question: string; label: string; file: string }
export type ZtsCard = { title: string; text: string; icon: string; color: string; theme: string; fields: { name: string; value: string }[]; footer: string }
export type ZtsOut = {
  card: ZtsCard
  only: boolean
  silent: boolean
  buttons: ZtsButton[]
  menu: ZtsMenu | null
  ask: ZtsAsk | null
  poll: { q: string; options: string[] } | null
  react: string[]
  dm: string[]
  error: string | null
  /** memory keys that changed (the server saves these) */
  dirty: string[]
  removed: string[]
  steps: number
}
export type ZtsCtx = {
  me: ZtsPerson
  bot: { name: string; ownerId: string }
  room?: { id: string; name: string } | null
  /** the runner's rank in the room: 0 none, 1 member, 2 mod, 3 admin, 4 owner */
  roomRank?: number
  files: ZtsFile[]
  /** what they typed after the command */
  args?: string
  /** people in the room (to find @mentions and {someone}) */
  people?: ZtsPerson[]
  /** button data / menu pick / form answer */
  extra?: { data?: string; picked?: string; input?: string; message?: string }
  /** the bot's memory. keys: b:<key> bot-wide, r:<room>:<key> per room, u:<user>:<key> per person, n:<user> names, cd:… cooldowns */
  memory: Map<string, string>
  now?: number
  /** minutes, like Date.getTimezoneOffset() (so {time} shows the runner's own clock) */
  tzOffset?: number
  rng?: () => number
  /** test mode: nothing is saved */
  test?: boolean
}

// ---------------------------------------------------------------- limits
export const LIMITS = {
  fileBytes: 4000,
  files: 60,
  commands: 25,
  steps: 20000,
  text: 1500,
  title: 80,
  buttons: 5,
  fields: 8,
  repeat: 25,
  useDepth: 3,
  react: 3,
  memoryKeys: 500,
  value: 300,
  cooldownMax: 7 * 86400e3
}
export const NAME_RE = /^[a-z0-9_-]{1,24}$/
/** ZeeT's own commands: a bot can't take these names */
export const RESERVED = new Set('8ball afk answer aura aurafarm bot bounty busy calc choose clap commands compliment countdown cure dare duel emojiquiz fact flip fortune free games gang gif guess help hide hottake hype infect iq joke lenny level make map me mock nhie nudge outbreak outbreaks pass pick poll potato quote random rate remind reveal reverse riddle roast roll rps scramble shop shrug slots stats status sticker stickers streak symptoms tableflip tag throw time top trivia truth unflip unmake unscramble vaccine vibe whois wyr yesno zts studio docs'.split(' '))
export const THEMES = ['default', 'neon', 'candy', 'galaxy', 'retro', 'terminal', 'gold', 'ocean', 'forest', 'sunset', 'ice', 'lava'] as const
export const COLORS: Record<string, string> = {
  purple: '#8b5cf6', pink: '#ec4899', red: '#ef4444', orange: '#f97316', yellow: '#eab308', green: '#22c55e',
  teal: '#14b8a6', blue: '#3b82f6', indigo: '#6366f1', gray: '#64748b', white: '#e5e7eb', black: '#111827', gold: '#f5c542'
}
const BUTTON_STYLES: Record<string, ZtsButton['style']> = {
  purple: 'purple', primary: 'purple', green: 'green', success: 'green', red: 'red', danger: 'red', gray: 'gray', grey: 'gray', secondary: 'gray', blue: 'blue'
}

// ---------------------------------------------------------------- kid-safe filter
// Not perfect on its own: every bot is also checked by a creator before it goes live.
const BAD = [
  /\bf+u+c+k+\w*/gi, /\bs+h+i+t+\w*/gi, /\bb+i+t+c+h+\w*/gi, /\bc+u+n+t+\w*/gi, /\ba+s+s+h+o+l+e+\w*/gi, /\bd+i+c+k+(head|s)?\b/gi,
  /\bp+u+s+s+y+\b/gi, /\bn+i+g+g+\w*/gi, /\bf+a+g+(got)?s?\b/gi, /\br+e+t+a+r+d+\w*/gi, /\bs+l+u+t+\w*/gi, /\bw+h+o+r+e+\w*/gi,
  /\bp+o+r+n+\w*/gi, /\bn+u+d+e+s?\b/gi, /\bk+y+s+\b/gi, /\bkill\s+your\s*self\b/gi, /\bwh?ore\b/gi, /\bdamn\b/gi, /\bbastard\w*/gi
]
export function clean(s: string): string {
  let out = s
  for (const re of BAD) out = out.replace(re, (w) => w[0] + '*'.repeat(Math.max(1, w.length - 1)))
  return out
}
export const isClean = (s: string) => clean(s) === s

// ---------------------------------------------------------------- parser
type Node = string | Block
type Block = { n: string; p: Node[] | null; v: Node[] | null }
const NAME_CH = /[A-Za-z0-9_.+\-=!?/#@]/

export function parse(src: string): Node[] {
  let i = 0
  function seq(stop: ')' | '}' | null): Node[] {
    const out: Node[] = []
    let text = ''
    let paren = 0
    const flush = () => { if (text) { out.push(text); text = '' } }
    while (i < src.length) {
      const c = src[i]
      if (c === '\\' && i + 1 < src.length) { text += src[i + 1]; i += 2; continue }
      if (stop === ')' && c === '(') paren++
      if (stop === ')' && c === ')') { if (paren === 0) break; paren-- }
      if (stop === '}' && c === '}') break
      if (c === '{') {
        const save = i
        const b = block()
        if (b) { flush(); out.push(b); continue }
        i = save
      }
      text += c
      i++
    }
    flush()
    return out
  }
  function block(): Block | null {
    // at '{'
    let j = i + 1
    let n = ''
    while (j < src.length && NAME_CH.test(src[j])) n += src[j++]
    if (!n || n.length > 32) return null
    i = j
    let p: Node[] | null = null
    let v: Node[] | null = null
    if (src[i] === '(') {
      i++
      p = seq(')')
      if (src[i] !== ')') return null
      i++
    }
    if (src[i] === ':') {
      i++
      v = seq('}')
    }
    if (src[i] !== '}') return null
    i++
    return { n: n.toLowerCase(), p, v }
  }
  return seq(null)
}

/** split nodes at a separator, only in plain text (never inside a nested block) */
function split(nodes: Node[] | null, sep = '|'): Node[][] {
  const parts: Node[][] = [[]]
  for (const n of nodes || []) {
    if (typeof n !== 'string') { parts[parts.length - 1].push(n); continue }
    const bits = n.split(sep)
    bits.forEach((b, k) => {
      if (k > 0) parts.push([])
      if (b) parts[parts.length - 1].push(b)
    })
  }
  return parts
}

// ---------------------------------------------------------------- header (--- ... ---)
export function parseMeta(body: string): { meta: ZtsMeta; script: string; errors: string[] } {
  const meta: ZtsMeta = { about: '', options: [], who: 'everyone', reply: 'everyone', aliases: [], triggers: [], match: 'word' }
  const errors: string[] = []
  const m = /^\s*---\s*\n([\s\S]*?)\n---\s*(\n|$)/.exec(body)
  if (!m) return { meta, script: body, errors }
  const lines = m[1].split('\n')
  let inOptions = false
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim() || line.trim().startsWith('#')) continue
    const opt = /^\s*-\s*([a-z0-9_]{1,20})\s*:\s*(.+)$/i.exec(line)
    if (inOptions && opt) {
      const name = opt[1].toLowerCase()
      const bits = opt[2].split(/,(?![^(]*\))/).map((x) => x.trim())
      const t = (bits[0] || 'text').toLowerCase()
      const choice = /^choice\s*\(([^)]*)\)$/.exec(t)
      const type: ZtsOptionType | null = choice ? 'choice' : (['text', 'word', 'number', 'person', 'yesno'].includes(t) ? (t as ZtsOptionType) : null)
      if (!type) { errors.push(`Option "${name}": "${bits[0]}" isn't a type. Use text, word, number, person, yesno or choice(a, b)`); continue }
      const o: ZtsOption = { name, type, required: bits.slice(1).some((x) => x.toLowerCase() === 'required') }
      if (choice) o.choices = choice[1].split(/[,|]/).map((x) => x.trim()).filter(Boolean).slice(0, 25)
      const about = bits.slice(1).find((x) => x.toLowerCase() !== 'required')
      if (about) o.about = about.replace(/^["']|["']$/g, '').slice(0, 60)
      if (meta.options.some((x) => x.name === name)) errors.push(`Option "${name}" is there twice`)
      else if (meta.options.length >= 10) errors.push('10 options max')
      else meta.options.push(o)
      continue
    }
    const kv = /^([a-z]+)\s*:\s*(.*)$/i.exec(line.trim())
    if (!kv) { errors.push(`Header line not understood: "${line.trim()}"`); continue }
    const k = kv[1].toLowerCase()
    const val = kv[2].trim()
    inOptions = k === 'options'
    if (k === 'options') { if (val) errors.push('Put each option on its own line under "options:", like "  - who: person, required"'); continue }
    if (k === 'about' || k === 'description') meta.about = val.slice(0, 100)
    else if (k === 'cooldown') { if (dur(val) === null) errors.push(`cooldown: "${val}" isn't a time like 30s, 5m or 1h`); else meta.cooldown = val }
    else if (k === 'who' || k === 'permission') {
      const w = val.toLowerCase() as ZtsWho
      if (!['everyone', 'members', 'mods', 'admins', 'roomowner', 'owner'].includes(w)) errors.push(`who: use everyone, members, mods, admins, roomowner or owner`)
      else meta.who = w
    } else if (k === 'reply') meta.reply = /only|me|ephemeral|private/i.test(val) ? 'only-me' : 'everyone'
    else if (k === 'theme') { if (!(THEMES as readonly string[]).includes(val.toLowerCase())) errors.push(`theme: try ${THEMES.join(', ')}`); else meta.theme = val.toLowerCase() }
    else if (k === 'icon') meta.icon = val.toLowerCase().slice(0, 24)
    else if (k === 'aliases' || k === 'alias') meta.aliases = val.split(/[,\s]+/).map((x) => x.toLowerCase().replace(/^\//, '')).filter((x) => NAME_RE.test(x)).slice(0, 5)
    else if (k === 'triggers' || k === 'trigger') meta.triggers = val.split(',').map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2 && x.length <= 40).slice(0, 20)
    else if (k === 'match') { const mm = val.toLowerCase(); if (!['word', 'start', 'exact', 'anywhere'].includes(mm)) errors.push('match: use word, start, exact or anywhere'); else meta.match = mm as ZtsMeta['match'] }
    else errors.push(`"${k}" isn't a header setting`)
  }
  const tail = meta.options.findIndex((o) => o.type === 'text')
  if (tail >= 0 && tail !== meta.options.length - 1) errors.push(`A "text" option takes the rest of the message, so "${meta.options[tail].name}" has to be the last option`)
  return { meta, script: body.slice(m[0].length), errors }
}

export function dur(s: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)\s*$/i.exec(s || '')
  if (!m) return null
  const n = parseFloat(m[1])
  const u = m[2][0].toLowerCase()
  const ms = n * (u === 's' ? 1e3 : u === 'm' ? 60e3 : u === 'h' ? 3600e3 : 86400e3)
  return ms > 0 && ms <= LIMITS.cooldownMax ? ms : null
}
const human = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  if (s < 60) return s + 's'
  if (s < 3600) return Math.ceil(s / 60) + 'm'
  if (s < 86400) return Math.round(s / 3600) + 'h'
  return Math.round(s / 86400) + 'd'
}

// ---------------------------------------------------------------- arguments
function tokens(raw: string): string[] {
  const out: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}
export function findPerson(q: string, people: ZtsPerson[]): ZtsPerson | null {
  const s = q.replace(/^@/, '').toLowerCase()
  if (!s) return null
  return people.find((p) => (p.handle || '').toLowerCase() === s) || people.find((p) => p.name.toLowerCase() === s) ||
    people.find((p) => p.name.toLowerCase().startsWith(s)) || null
}
export function usage(name: string, meta: ZtsMeta) {
  return '/' + name + meta.options.map((o) => ' ' + (o.required ? '<' : '[') + o.name + (o.type === 'choice' ? ': ' + (o.choices || []).join('|') : '') + (o.required ? '>' : ']')).join('')
}
export function parseArgs(name: string, meta: ZtsMeta, raw: string, people: ZtsPerson[]) {
  const t = tokens(raw || '')
  const values: Record<string, string> = {}
  const persons: Record<string, ZtsPerson> = {}
  let k = 0
  for (const o of meta.options) {
    if (o.type === 'text') { const rest = t.slice(k).join(' '); k = t.length; if (rest) values[o.name] = rest.slice(0, 300) }
    else if (k < t.length) {
      const tok = t[k]
      if (o.type === 'person') {
        const p = findPerson(tok, people)
        if (!p) return { error: `Can't find "${tok}" here. Use their @handle. Usage: ${usage(name, meta)}` }
        persons[o.name] = p; values[o.name] = p.name; k++
      } else if (o.type === 'number') {
        const n = Number(tok)
        if (!Number.isFinite(n)) return { error: `"${o.name}" has to be a number. Usage: ${usage(name, meta)}` }
        values[o.name] = String(n); k++
      } else if (o.type === 'choice') {
        const c = (o.choices || []).find((x) => x.toLowerCase() === tok.toLowerCase())
        if (!c) return { error: `"${o.name}" can be ${(o.choices || []).join(', ')}` }
        values[o.name] = c; k++
      } else if (o.type === 'yesno') {
        if (!/^(yes|no|y|n|true|false|on|off)$/i.test(tok)) return { error: `"${o.name}" is yes or no` }
        values[o.name] = /^(yes|y|true|on)$/i.test(tok) ? 'yes' : 'no'; k++
      } else { values[o.name] = tok.slice(0, 100); k++ }
    }
    if (o.required && values[o.name] === undefined) return { error: `Missing "${o.name}"${o.about ? ' (' + o.about + ')' : ''}. Usage: ${usage(name, meta)}` }
  }
  return { values, persons, extra: t.slice(k) }
}

// ---------------------------------------------------------------- safe maths
export function calc(src: string): number | null {
  const s = src.replace(/\s+/g, '').toLowerCase()
  if (!s || s.length > 200) return null
  let i = 0
  const FN: Record<string, (...a: number[]) => number> = { round: Math.round, floor: Math.floor, ceil: Math.ceil, abs: Math.abs, min: Math.min, max: Math.max, sqrt: Math.sqrt }
  function expr(): number { let v = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r } return v }
  function term(): number { let v = pow(); while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const o = s[i++]; const r = pow(); v = o === '*' ? v * r : o === '/' ? v / r : v % r } return v }
  function pow(): number { const b = unary(); if (s[i] === '^') { i++; return Math.pow(b, pow()) } return b }
  function unary(): number { if (s[i] === '-') { i++; return -unary() } if (s[i] === '+') { i++; return unary() } return atom() }
  function atom(): number {
    const f = /^[a-z]+/.exec(s.slice(i))
    if (f) {
      i += f[0].length
      if (s[i++] !== '(') throw 0
      const args = [expr()]
      while (s[i] === ',') { i++; args.push(expr()) }
      if (s[i++] !== ')') throw 0
      if (!FN[f[0]]) throw 0
      return FN[f[0]](...args)
    }
    if (s[i] === '(') { i++; const v = expr(); if (s[i++] !== ')') throw 0; return v }
    const m = /^\d+(\.\d+)?/.exec(s.slice(i))
    if (!m) throw 0
    i += m[0].length
    return parseFloat(m[0])
  }
  try { const v = expr(); return i === s.length && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null } catch { return null }
}

// ---------------------------------------------------------------- the block list (Studio hints + docs cheat sheet use this too)
export type BlockDoc = { name: string; syntax: string; about: string; group: string; aliases?: string[] }
export const BLOCKS: BlockDoc[] = [
  // people and places
  { group: 'People & places', name: 'me', syntax: '{me}', about: 'Name of the person who used the command (also {me.handle}, {me.mention})' },
  { group: 'People & places', name: 'target', syntax: '{target}', about: 'The first person option, or whoever they @mentioned (also {target.handle})' },
  { group: 'People & places', name: 'someone', syntax: '{someone}', about: 'A random person in the room' },
  { group: 'People & places', name: 'people', syntax: '{people}', about: 'How many people are in the room' },
  { group: 'People & places', name: 'room', syntax: '{room}', about: 'The room name' },
  { group: 'People & places', name: 'bot', syntax: '{bot}', about: "Your bot's name" },
  // what they typed
  { group: 'What they typed', name: 'args', syntax: '{args}', about: 'Everything typed after the command' },
  { group: 'What they typed', name: '1', syntax: '{1} {2} {3+}', about: 'One word of what they typed. {3+} = word 3 to the end' },
  { group: 'What they typed', name: 'argcount', syntax: '{argcount}', about: 'How many words they typed' },
  { group: 'What they typed', name: '<option>', syntax: '{flavor}', about: 'The value of an option from the header, by its name' },
  { group: 'What they typed', name: 'picked', syntax: '{picked}', about: 'What someone picked in a menu (in the menu file)' },
  { group: 'What they typed', name: 'input', syntax: '{input}', about: 'What someone typed in a form (in the form file)' },
  { group: 'What they typed', name: 'data', syntax: '{data}', about: 'The data a button carried (in the button file)' },
  { group: 'What they typed', name: 'message', syntax: '{message}', about: 'The chat message that set off a trigger (events/message)' },
  // variables
  { group: 'Variables', name: '=', syntax: '{=(name):value}', about: 'Save a value under a name for this run. Use it later as {name}', aliases: ['set', 'let'] },
  { group: 'Variables', name: 'get', syntax: '{get:name}', about: 'Read a variable (same as {name})' },
  { group: 'Variables', name: 'default', syntax: '{default(name):value}', about: "Set a variable only if it's empty" },
  // logic
  { group: 'Logic', name: 'if', syntax: '{if(a=b):then|else}', about: 'Pick between two answers. Compare with = != > < >= <= has in startswith' },
  { group: 'Logic', name: 'any', syntax: '{any(a=1|b=2):then|else}', about: 'True if any check is true' },
  { group: 'Logic', name: 'all', syntax: '{all(a=1|b=2):then|else}', about: 'True only if every check is true' },
  { group: 'Logic', name: 'not', syntax: '{not:true}', about: 'Flips true and false' },
  { group: 'Logic', name: 'switch', syntax: '{switch(value):a=one|b=two|else}', about: 'Pick the answer whose label matches the value' },
  { group: 'Logic', name: 'stop', syntax: '{stop:message}', about: 'End the script right here (optionally with a message)', aliases: ['break'] },
  // chance
  { group: 'Chance', name: 'random', syntax: '{random:a|b|c}', about: 'Pick one at random. Add weights like 3*common|1*rare', aliases: ['pick', 'rand', 'choose'] },
  { group: 'Chance', name: 'num', syntax: '{num:1-100}', about: 'A random whole number between two numbers', aliases: ['range'] },
  { group: 'Chance', name: 'chance', syntax: '{chance(25):yes|no}', about: 'The first answer 25% of the time, else the second' },
  { group: 'Chance', name: 'coin', syntax: '{coin}', about: 'heads or tails' },
  { group: 'Chance', name: 'dice', syntax: '{dice:2d6}', about: 'Roll dice and add them up' },
  { group: 'Chance', name: 'shuffle', syntax: '{shuffle:a|b|c}', about: 'The list in a random order' },
  // maths
  { group: 'Maths', name: 'math', syntax: '{math:2*(3+4)}', about: '+ - * / % ^ and round() floor() ceil() abs() min() max() sqrt()', aliases: ['m', 'calc'] },
  { group: 'Maths', name: 'commas', syntax: '{commas:12000}', about: 'Big numbers with commas: 12,000' },
  { group: 'Maths', name: 'ordinal', syntax: '{ordinal:3}', about: '3 becomes 3rd' },
  // text
  { group: 'Text', name: 'upper', syntax: '{upper:text}', about: 'TEXT IN CAPITALS' },
  { group: 'Text', name: 'lower', syntax: '{lower:TEXT}', about: 'text in small letters' },
  { group: 'Text', name: 'title', syntax: '{title:hello there}', about: 'Hello There (also sets the card title when used alone at the top: see {cardtitle})' },
  { group: 'Text', name: 'trim', syntax: '{trim: text }', about: 'Takes spaces off both ends' },
  { group: 'Text', name: 'len', syntax: '{len:text}', about: 'How many letters', aliases: ['length'] },
  { group: 'Text', name: 'reverse', syntax: '{reverse:text}', about: 'txet' },
  { group: 'Text', name: 'replace', syntax: '{replace(old,new):text}', about: 'Swap every old for new' },
  { group: 'Text', name: 'contains', syntax: '{contains(word):text}', about: 'true if the text has that word in it' },
  { group: 'Text', name: 'startswith', syntax: '{startswith(x):text}', about: 'true if the text starts with x (also {endswith})' },
  { group: 'Text', name: 'substr', syntax: '{substr(1,5):text}', about: 'Letters 1 to 5 of the text' },
  { group: 'Text', name: 'repeat', syntax: '{repeat(3):hip hip hooray }', about: 'Say it again and again (25 times max). {i} is the count' },
  { group: 'Text', name: 'mock', syntax: '{mock:text}', about: 'tExT LiKe ThIs' },
  { group: 'Text', name: 'spoiler', syntax: '{spoiler:text}', about: 'Hidden until tapped' },
  { group: 'Text', name: 'pipe', syntax: '{pipe}', about: 'A | that doesn\'t split a list (also {lb} and {rb} for { and })' },
  { group: 'Text', name: '//', syntax: '{//:a note to yourself}', about: "A comment. It doesn't show up", aliases: ['note', 'comment'] },
  // lists
  { group: 'Lists', name: 'list', syntax: '{list(2):a|b|c}', about: 'Item number 2 (or last)', aliases: ['index'] },
  { group: 'Lists', name: 'items', syntax: '{items:a|b|c}', about: 'How many things are in the list' },
  { group: 'Lists', name: 'in', syntax: '{in(b):a|b|c}', about: 'true if it is in the list' },
  { group: 'Lists', name: 'join', syntax: '{join(, ):a|b|c}', about: 'Put the list back together with something between' },
  { group: 'Lists', name: 'sort', syntax: '{sort:c|a|b}', about: 'The list A to Z' },
  // time
  { group: 'Time', name: 'time', syntax: '{time}', about: 'The time now, like 4:05 PM' },
  { group: 'Time', name: 'date', syntax: '{date}', about: 'Today, like Dec 10, 2026' },
  { group: 'Time', name: 'day', syntax: '{day}', about: 'Today, like Thursday' },
  { group: 'Time', name: 'unix', syntax: '{unix}', about: 'Seconds since 1970 (handy to save and compare)' },
  { group: 'Time', name: 'ago', syntax: '{ago:{load:me.last}}', about: 'How long ago a saved {unix} was, like 5m' },
  // memory
  { group: 'Memory', name: 'save', syntax: '{save(key):value}', about: 'Remember a value. Keys: name (whole bot), me.name (per person), room.name (per room), target.name' },
  { group: 'Memory', name: 'load', syntax: '{load:key}', about: 'Read a remembered value', aliases: ['mem', 'recall'] },
  { group: 'Memory', name: 'count+', syntax: '{count+:cookies} {count+(5):me.coins}', about: 'Add to a counter (1, or the amount in brackets)' },
  { group: 'Memory', name: 'count-', syntax: '{count-(2):me.coins}', about: 'Take away from a counter' },
  { group: 'Memory', name: 'count', syntax: '{count:cookies}', about: 'A counter\'s number (0 if never used)' },
  { group: 'Memory', name: 'push', syntax: '{push(room.list):item}', about: 'Add an item to a saved list (a|b|c)', aliases: ['append'] },
  { group: 'Memory', name: 'pull', syntax: '{pull(room.list):item}', about: 'Take an item out of a saved list' },
  { group: 'Memory', name: 'forget', syntax: '{forget:key}', about: 'Delete a remembered value' },
  { group: 'Memory', name: 'top', syntax: '{top(coins):5}', about: 'A leaderboard of a per-person counter (me.coins)' },
  { group: 'Memory', name: 'rank', syntax: '{rank:coins}', about: 'Where you are on that leaderboard' },
  { group: 'Memory', name: 'uses', syntax: '{uses}', about: 'How many times this command has been used' },
  // rules
  { group: 'Rules', name: 'cooldown', syntax: '{cooldown:30s} {cooldown(room):1m|Chill for {wait}}', about: 'Slow it down. Per person, or (room) / (bot) for everyone' },
  { group: 'Rules', name: 'require', syntax: '{require(mods):Only mods!}', about: 'Only these can use it: owner, roomowner, admins, mods, members, @handle' },
  { group: 'Rules', name: 'blacklist', syntax: '{blacklist(@handle):Not you}', about: "These can't use it" },
  { group: 'Rules', name: 'only-me', syntax: '{only-me}', about: 'Only the person who used it sees the reply', aliases: ['ephemeral', 'whisper'] },
  { group: 'Rules', name: 'silent', syntax: '{silent}', about: 'No reply card (the script still runs)' },
  // the card
  { group: 'The card', name: 'cardtitle', syntax: '{cardtitle:Cookie time}', about: 'The big title on the card', aliases: ['heading'] },
  { group: 'The card', name: 'icon', syntax: '{icon:trophy}', about: 'The little icon (trophy, brain, dices, flame, star, heart, zap, gift, rocket…)' },
  { group: 'The card', name: 'color', syntax: '{color:pink} {color:#ff00aa}', about: 'The card color', aliases: ['colour'] },
  { group: 'The card', name: 'theme', syntax: '{theme:neon}', about: 'A card skin: ' + THEMES.join(', ') },
  { group: 'The card', name: 'field', syntax: '{field(Score):10}', about: 'A labelled box on the card (8 max)' },
  { group: 'The card', name: 'footer', syntax: '{footer:small print}', about: 'Small text at the bottom' },
  // buttons and more
  { group: 'Buttons & more', name: 'button', syntax: '{button(Eat it|green|data):eat}', about: 'A button that runs buttons/eat.zts when tapped (5 max)' },
  { group: 'Buttons & more', name: 'menu', syntax: '{menu(Pick one|pick):red|green|blue}', about: 'A pick menu; buttons/pick.zts gets {picked}' },
  { group: 'Buttons & more', name: 'ask', syntax: '{ask(Your name?|Answer):hello}', about: 'A button that opens a little form; buttons/hello.zts gets {input}', aliases: ['form'] },
  { group: 'Buttons & more', name: 'poll', syntax: '{poll:Pizza?|Yes|No}', about: 'A real ZeeT poll' },
  { group: 'Buttons & more', name: 'react', syntax: '{react:🔥}', about: 'Floats an emoji up the room (3 max)' },
  { group: 'Buttons & more', name: 'dm', syntax: '{dm:Psst, your code is 42}', about: "Sends a note to the person's inbox (only to them)" },
  // building blocks
  { group: 'Building blocks', name: 'use', syntax: '{use:greeting}', about: 'Runs lib/greeting.zts right here, like importing code', aliases: ['import', 'include'] }
]
const ALIAS: Record<string, string> = {}
for (const b of BLOCKS) for (const a of b.aliases || []) ALIAS[a] = b.name

// ---------------------------------------------------------------- run
export function emptyOut(): ZtsOut {
  return { card: { title: '', text: '', icon: '', color: '', theme: '', fields: [], footer: '' }, only: false, silent: false, buttons: [], menu: null, ask: null, poll: null, react: [], dm: [], error: null, dirty: [], removed: [], steps: 0 }
}

class Halt {
  msg: string | null
  only: boolean
  text = ''
  constructor(msg: string | null, only = false) { this.msg = msg; this.only = only }
}

class Runner {
  out = emptyOut()
  vars = new Map<string, string>()
  steps = 0
  depth = 0
  dirty = new Set<string>()
  removed = new Set<string>()
  ctx: ZtsCtx
  path: string
  name: string
  meta: ZtsMeta
  constructor(ctx: ZtsCtx, path: string, name: string, meta: ZtsMeta) { this.ctx = ctx; this.path = path; this.name = name; this.meta = meta }
  rnd() { return (this.ctx.rng || Math.random)() }
  now() { return this.ctx.now ?? Date.now() }
  tick(n = 1) { this.steps += n; if (this.steps > LIMITS.steps) throw new Error('Your script is doing too much (over ' + LIMITS.steps + ' steps). Make it simpler.') }

  ev(nodes: Node[] | null): string {
    if (!nodes) return ''
    let s = ''
    for (const n of nodes) {
      this.tick()
      try {
        s += typeof n === 'string' ? n : this.block(n)
      } catch (e) {
        if (e instanceof Halt) e.text = s + e.text
        throw e
      }
      if (s.length > 20000) throw new Error('That reply is way too long')
    }
    return s
  }
  evt(nodes: Node[] | null) { return this.ev(nodes).trim() }
  parts(nodes: Node[] | null, sep = '|') { return split(nodes, sep) }
  /** list items: written out (a|b|c, only the picked one runs) or built by a block ({load:list} gives "a|b|c") */
  dyn(nodes: Node[] | null): Node[][] {
    const p = split(nodes)
    if (p.length === 1 && p[0].some((n) => typeof n !== 'string')) return this.ev(nodes).split('|').map((x) => [x])
    return p
  }

  // ---------- memory
  key(raw: string): string | null {
    const k = raw.trim().toLowerCase().replace(/\s+/g, '_')
    const scoped = /^(me|target|room)\.([a-z0-9_-]{1,32})$/.exec(k)
    if (scoped) {
      if (scoped[1] === 'me') return 'u:' + this.ctx.me.id + ':' + scoped[2]
      if (scoped[1] === 'target') { const t = this.target(); return t ? 'u:' + t.id + ':' + scoped[2] : null }
      return this.ctx.room ? 'r:' + this.ctx.room.id + ':' + scoped[2] : 'r:none:' + scoped[2]
    }
    return /^[a-z0-9_-]{1,32}$/.test(k) ? 'b:' + k : null
  }
  mget(k: string) { return this.ctx.memory.get(k) }
  mset(k: string, v: string) {
    if (!this.ctx.memory.has(k) && /^[bur]:/.test(k) && [...this.ctx.memory.keys()].filter((x) => /^[bur]:/.test(x)).length >= LIMITS.memoryKeys) throw new Error('Your bot remembers too much (' + LIMITS.memoryKeys + ' things). Use {forget} on old stuff.')
    this.ctx.memory.set(k, v.slice(0, LIMITS.value))
    this.dirty.add(k); this.removed.delete(k)
    const u = /^u:([^:]+):/.exec(k)
    if (u) { // remember names for leaderboards
      const p = u[1] === this.ctx.me.id ? this.ctx.me : this.target()?.id === u[1] ? this.target() : null
      if (p && this.ctx.memory.get('n:' + p.id) !== p.name) { this.ctx.memory.set('n:' + p.id, p.name); this.dirty.add('n:' + p.id) }
    }
  }
  mdel(k: string) { this.ctx.memory.delete(k); this.removed.add(k); this.dirty.delete(k) }

  target(): ZtsPerson | null {
    const v = this.vars.get('__target')
    if (v) { try { return JSON.parse(v) } catch { return null } }
    return null
  }

  // ---------- checks
  cond(raw: string): boolean {
    const s = raw.trim()
    const m = /^(.*?)\s*(==|!=|>=|<=|=|>|<|\bhas\b|\bin\b|\bstartswith\b|\bendswith\b)\s*(.*)$/i.exec(s)
    if (!m) return truthy(s)
    const a = m[1].trim(), op = m[2].toLowerCase(), b = m[3].trim()
    const na = Number(a), nb = Number(b)
    const nums = a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)
    switch (op) {
      case '=': case '==': return nums ? na === nb : a.toLowerCase() === b.toLowerCase()
      case '!=': return nums ? na !== nb : a.toLowerCase() !== b.toLowerCase()
      case '>': return nums ? na > nb : a > b
      case '<': return nums ? na < nb : a < b
      case '>=': return nums ? na >= nb : a >= b
      case '<=': return nums ? na <= nb : a <= b
      case 'has': return a.toLowerCase().includes(b.toLowerCase())
      case 'in': return b.toLowerCase().split(/\s*[,|]\s*/).includes(a.toLowerCase())
      case 'startswith': return a.toLowerCase().startsWith(b.toLowerCase())
      case 'endswith': return a.toLowerCase().endsWith(b.toLowerCase())
    }
    return false
  }
  allowed(list: string): boolean {
    const rank = this.ctx.roomRank ?? 0
    const isOwner = this.ctx.me.id === this.ctx.bot.ownerId
    return list.split(/[|,\s]+/).filter(Boolean).some((w) => {
      const x = w.toLowerCase()
      if (x === 'everyone') return true
      if (x === 'owner' || x === 'botowner') return isOwner
      if (x === 'roomowner') return rank >= 4
      if (x === 'admins' || x === 'admin') return rank >= 3 || isOwner
      if (x === 'mods' || x === 'mod') return rank >= 2 || isOwner
      if (x === 'members' || x === 'member') return rank >= 1 || isOwner
      if (x.startsWith('@')) return (this.ctx.me.handle || '').toLowerCase() === x.slice(1)
      return false
    })
  }
  cooldown(scope: string, ms: number, msg: (() => string) | null) {
    const who = scope === 'room' ? 'room:' + (this.ctx.room?.id || 'none') : scope === 'bot' ? 'all' : this.ctx.me.id
    const k = 'cd:' + this.name + ':' + who
    const until = Number(this.mget(k) || 0)
    const now = this.now()
    if (until > now) {
      this.vars.set('wait', human(until - now))
      throw new Halt(msg ? msg() : `Slow down! Try /${this.name} again in ${human(until - now)}`, true)
    }
    this.mset(k, String(now + ms))
  }

  // ---------- blocks
  block(b: Block): string {
    // your own variables and option names win over block names
    if (!b.p && !b.v && this.vars.has(b.n)) return this.vars.get(b.n)!
    const n = ALIAS[b.n] || b.n
    const P = () => this.evt(b.p)
    const V = () => this.ev(b.v)
    const VT = () => this.evt(b.v)
    const list = () => this.dyn(b.v).map((x) => this.evt(x))
    switch (n) {
      // ---- people & places
      case 'me': case 'me.name': case 'user': return this.ctx.me.name
      case 'me.handle': return this.ctx.me.handle || ''
      case 'me.mention': return '@' + (this.ctx.me.handle || this.ctx.me.name)
      case 'target': case 'target.name': return (this.target() || this.ctx.me).name
      case 'target.handle': return (this.target() || this.ctx.me).handle || ''
      case 'target.mention': { const t = this.target() || this.ctx.me; return '@' + (t.handle || t.name) }
      case 'someone': { const p = (this.ctx.people || []).filter((x) => x.id !== this.ctx.me.id); return p.length ? p[Math.floor(this.rnd() * p.length)].name : this.ctx.me.name }
      case 'people': return String((this.ctx.people || []).length || 1)
      case 'room': case 'room.name': return this.ctx.room?.name || 'here'
      case 'bot': case 'bot.name': return this.ctx.bot.name
      // ---- what they typed
      case 'args': return this.vars.get('__args') || ''
      case 'argcount': return String((this.vars.get('__args') || '').split(/\s+/).filter(Boolean).length)
      case 'picked': return this.ctx.extra?.picked || ''
      case 'input': return this.ctx.extra?.input || ''
      case 'data': return this.ctx.extra?.data || ''
      case 'message': return this.ctx.extra?.message || ''
      case 'i': return this.vars.get('i') || ''
      case 'wait': return this.vars.get('wait') || ''
      // ---- variables
      case '=': { const k = P().toLowerCase(); if (k) this.vars.set(k, V()); return '' }
      case 'get': return this.vars.get(VT().toLowerCase()) ?? ''
      case 'default': { const k = P().toLowerCase(); if (k && !this.vars.get(k)) this.vars.set(k, V()); return '' }
      // ---- logic
      case 'if': {
        const [yes, no] = this.parts(b.v)
        return this.cond(P()) ? this.ev(yes || null) : this.ev(no || null)
      }
      case 'any': case 'all': {
        const checks = this.parts(b.p).map((x) => this.cond(this.evt(x)))
        const ok = n === 'any' ? checks.some(Boolean) : checks.every(Boolean)
        const [yes, no] = this.parts(b.v)
        return b.v ? (ok ? this.ev(yes || null) : this.ev(no || null)) : String(ok)
      }
      case 'not': return String(!truthy(VT()))
      case 'switch': {
        const val = P().toLowerCase()
        const opts = this.parts(b.v)
        for (const o of opts) {
          const t = o[0]
          if (typeof t === 'string' && t.includes('=')) {
            const at = t.indexOf('=')
            if (t.slice(0, at).trim().toLowerCase() === val) return this.ev([t.slice(at + 1), ...o.slice(1)])
          } else if (o === opts[opts.length - 1]) return this.ev(o)
        }
        return ''
      }
      case 'stop': { const m = b.v ? VT() : null; throw new Halt(m) }
      // ---- chance
      case 'random': {
        const opts = this.dyn(b.v).filter((o) => o.length)
        if (!opts.length) return ''
        const w = opts.map((o) => { const t = o[0]; const m = typeof t === 'string' ? /^\s*(\d{1,4})\*/.exec(t) : null; return m ? Number(m[1]) : 1 })
        let r = this.rnd() * w.reduce((a, x) => a + x, 0)
        let k = 0
        while (k < w.length - 1 && r >= w[k]) { r -= w[k]; k++ }
        const o = opts[k]
        const t = o[0]
        return typeof t === 'string' && /^\s*\d{1,4}\*/.test(t) ? this.ev([t.replace(/^\s*\d{1,4}\*/, ''), ...o.slice(1)]) : this.ev(o)
      }
      case 'num': {
        const m = /^\s*(-?\d+)\s*(?:-|to|,)\s*(-?\d+)\s*$/.exec(VT())
        if (!m) return '0'
        const lo = Math.min(+m[1], +m[2]), hi = Math.max(+m[1], +m[2])
        return String(lo + Math.floor(this.rnd() * (hi - lo + 1)))
      }
      case 'chance': {
        const pct = Math.max(0, Math.min(100, Number(P()) || 0))
        const [yes, no] = this.parts(b.v)
        return this.rnd() * 100 < pct ? this.ev(yes || null) : this.ev(no || null)
      }
      case 'coin': return this.rnd() < 0.5 ? 'heads' : 'tails'
      case 'dice': {
        const m = /^\s*(\d{0,2})d(\d{1,4})\s*([+-]\s*\d+)?\s*$/i.exec(VT() || 'd6')
        if (!m) return '0'
        const cnt = Math.min(20, Number(m[1] || 1)), sides = Math.max(2, Number(m[2]))
        let t = Number((m[3] || '0').replace(/\s/g, ''))
        for (let k = 0; k < cnt; k++) t += 1 + Math.floor(this.rnd() * sides)
        return String(t)
      }
      case 'shuffle': {
        const l = list()
        for (let k = l.length - 1; k > 0; k--) { const j = Math.floor(this.rnd() * (k + 1)); [l[k], l[j]] = [l[j], l[k]] }
        return l.join(', ')
      }
      // ---- maths
      case 'math': case 'm': { const v = calc(VT()); return v === null ? 'NaN' : String(v) }
      case 'commas': { const v = Number(VT()); return Number.isFinite(v) ? v.toLocaleString('en-US') : VT() }
      case 'ordinal': { const v = Math.floor(Number(VT())); if (!Number.isFinite(v)) return VT(); const s = ['th', 'st', 'nd', 'rd'], r = v % 100; return v + (s[(r - 20) % 10] || s[r] || s[0]) }
      // ---- text
      case 'upper': return V().toUpperCase()
      case 'lower': return V().toLowerCase()
      case 'title': return V().replace(/\b\w/g, (c) => c.toUpperCase())
      case 'trim': return VT()
      case 'len': return String([...V()].length)
      case 'reverse': return [...V()].reverse().join('')
      case 'replace': { const [a, c] = P().split(','); return a ? V().split(a).join(c ?? '') : V() }
      case 'contains': return String(V().toLowerCase().includes(P().toLowerCase()))
      case 'startswith': return String(VT().toLowerCase().startsWith(P().toLowerCase()))
      case 'endswith': return String(VT().toLowerCase().endsWith(P().toLowerCase()))
      case 'substr': { const [a, c] = P().split(',').map((x) => parseInt(x)); const t = [...V()]; return t.slice(Math.max(0, (a || 1) - 1), c || t.length).join('') }
      case 'repeat': {
        const times = Math.max(0, Math.min(LIMITS.repeat, parseInt(P()) || 0))
        let s = ''
        for (let k = 1; k <= times; k++) { this.vars.set('i', String(k)); s += this.ev(b.v) }
        return s
      }
      case 'mock': return [...V()].map((c, k) => (k % 2 ? c.toUpperCase() : c.toLowerCase())).join('')
      case 'spoiler': return '||' + VT() + '||'
      case '//': case 'note': case 'comment': return ''
      // ---- lists
      case 'list': {
        const l = list()
        const at = P().toLowerCase()
        const k = at === 'last' ? l.length - 1 : at === 'random' ? Math.floor(this.rnd() * l.length) : (parseInt(at) || 1) - 1
        return l[k] ?? ''
      }
      case 'items': return String(list().filter((x) => x !== '').length)
      case 'in': { const x = P().toLowerCase(); return String(list().some((y) => y.toLowerCase() === x)) }
      case 'join': return list().join(b.p ? this.ev(b.p) : ', ')
      case 'sort': return list().sort((a, c) => a.localeCompare(c)).join(', ')
      // ---- time
      case 'time': case 'date': case 'day': {
        const d = new Date(this.now() - (this.ctx.tzOffset || 0) * 60000)
        if (n === 'time') { const h = d.getUTCHours(); return ((h % 12) || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (h < 12 ? ' AM' : ' PM') }
        if (n === 'day') return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()]
        return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear()
      }
      case 'unix': return String(Math.floor(this.now() / 1000))
      case 'ago': { const t = Number(VT()); return Number.isFinite(t) && t > 0 ? human(Math.max(1000, this.now() - t * 1000)) : 'never' }
      // ---- memory
      case 'save': { const k = this.key(P()); if (k) this.mset(k, V()); return '' }
      case 'load': { const k = this.key(VT()); return (k && this.mget(k)) || '' }
      case 'count+': case 'count-': {
        const k = this.key(VT())
        if (!k) return ''
        const by = b.p ? Number(P()) : 1
        const v = (Number(this.mget(k)) || 0) + (n === 'count+' ? 1 : -1) * (Number.isFinite(by) ? by : 1)
        this.mset(k, String(Math.round(v * 1e6) / 1e6))
        return ''
      }
      case 'push': case 'pull': {
        const k = this.key(P())
        if (!k) return ''
        const item = VT().replace(/\|/g, '/')
        const cur = (this.mget(k) || '').split('|').filter(Boolean)
        const next = n === 'push' ? [...cur, item] : cur.filter((x) => x.toLowerCase() !== item.toLowerCase())
        if (n === 'push' && next.join('|').length > LIMITS.value) throw new Error('That saved list is full (' + LIMITS.value + ' letters)')
        if (next.length) this.mset(k, next.join('|')); else this.mdel(k)
        return ''
      }
      case 'pipe': return '|'
      case 'lb': return '{'
      case 'rb': return '}'
      case 'count': { const k = this.key(VT()); return String((k && Number(this.mget(k))) || 0) }
      case 'forget': { const k = this.key(VT()); if (k) this.mdel(k); return '' }
      case 'top': case 'rank': {
        const field = (n === 'top' ? P() : VT()).toLowerCase().replace(/^me\./, '')
        const rows: { id: string; v: number }[] = []
        for (const [k, v] of this.ctx.memory) { const m = /^u:([^:]+):(.+)$/.exec(k); if (m && m[2] === field) rows.push({ id: m[1], v: Number(v) || 0 }) }
        rows.sort((a, c) => c.v - a.v)
        if (n === 'rank') { const k = rows.findIndex((r) => r.id === this.ctx.me.id); return k < 0 ? 'unranked' : '#' + (k + 1) }
        const howMany = Math.max(1, Math.min(10, parseInt(VT()) || 5))
        if (!rows.length) return 'Nobody yet'
        return rows.slice(0, howMany).map((r, k) => `${k + 1}. ${this.ctx.memory.get('n:' + r.id) || 'someone'}: ${r.v.toLocaleString('en-US')}`).join('\n')
      }
      case 'uses': return this.vars.get('__uses') || '1'
      // ---- rules
      case 'cooldown': {
        const [t, m] = this.parts(b.v)
        const ms = dur(this.evt(t || null))
        if (ms === null) throw new Error('{cooldown} needs a time like 30s, 5m or 1h')
        const scope = P().toLowerCase()
        this.cooldown(scope === 'room' || scope === 'bot' ? scope : 'me', ms, m ? () => this.evt(m) : null)
        return ''
      }
      case 'require': { if (!this.allowed(P() || 'everyone')) throw new Halt(VT() || "You can't use that one", true); return '' }
      case 'blacklist': { if (this.allowed(P())) throw new Halt(VT() || "You can't use that one", true); return '' }
      case 'only-me': this.out.only = true; return ''
      case 'silent': this.out.silent = true; return ''
      // ---- the card
      case 'cardtitle': this.out.card.title = VT().slice(0, LIMITS.title); return ''
      case 'icon': this.out.card.icon = VT().toLowerCase().slice(0, 24); return ''
      case 'color': { const c = VT().toLowerCase(); this.out.card.color = COLORS[c] || (/^#[0-9a-f]{6}$/.test(c) ? c : ''); return '' }
      case 'theme': { const t = VT().toLowerCase(); if ((THEMES as readonly string[]).includes(t)) this.out.card.theme = t; return '' }
      case 'field': { if (this.out.card.fields.length < LIMITS.fields) this.out.card.fields.push({ name: P().slice(0, 40), value: VT().slice(0, 200) }); return '' }
      case 'footer': this.out.card.footer = VT().slice(0, 120); return ''
      // ---- buttons and more
      case 'button': {
        const [label, style, data] = (b.p ? this.parts(b.p).map((x) => this.evt(x)) : ['Tap'])
        const file = VT().toLowerCase()
        if (!NAME_RE.test(file)) throw new Error(`{button} needs a file name like {button(Tap me):tap} (it runs buttons/tap.zts)`)
        if (this.out.buttons.length >= LIMITS.buttons) throw new Error(LIMITS.buttons + ' buttons max')
        this.out.buttons.push({ label: (label || 'Tap').slice(0, 40), style: BUTTON_STYLES[(style || '').toLowerCase()] || 'purple', file, data: (data || '').slice(0, 100) })
        return ''
      }
      case 'menu': {
        const [ph, file] = this.parts(b.p).map((x) => this.evt(x))
        const f = (file || '').toLowerCase()
        if (!NAME_RE.test(f)) throw new Error('{menu} needs a file: {menu(Pick one|pick):a|b|c}')
        this.out.menu = { placeholder: (ph || 'Pick one').slice(0, 60), options: list().filter(Boolean).slice(0, 25).map((x) => x.slice(0, 60)), file: f }
        return ''
      }
      case 'ask': case 'form': {
        const [q, label] = this.parts(b.p).map((x) => this.evt(x))
        const f = VT().toLowerCase()
        if (!NAME_RE.test(f)) throw new Error('{ask} needs a file: {ask(Your question?):answer}')
        this.out.ask = { question: (q || 'Type something').slice(0, 100), label: (label || 'Answer').slice(0, 30), file: f }
        return ''
      }
      case 'poll': {
        const [q, ...opts] = list()
        if (q && opts.length >= 2) this.out.poll = { q: q.slice(0, 120), options: opts.slice(0, 6).map((x) => x.slice(0, 60)) }
        return ''
      }
      case 'react': { const e = VT(); if (e && [...e].length <= 4 && this.out.react.length < LIMITS.react) this.out.react.push(e); return '' }
      case 'dm': { if (this.out.dm.length < 1) this.out.dm.push(VT().slice(0, 300)); return '' }
      // ---- building blocks
      case 'use': {
        const name = VT().toLowerCase()
        const f = this.ctx.files.find((x) => x.path === 'lib/' + name + '.zts')
        if (!f) throw new Error(`{use:${name}}: there's no lib/${name}.zts`)
        if (this.depth >= LIMITS.useDepth) throw new Error('{use} goes ' + LIMITS.useDepth + ' deep at most')
        this.depth++
        try { return this.ev(parse(parseMeta(f.body).script)) } finally { this.depth-- }
      }
    }
    // {1} {2} {3+}
    const num = /^(\d{1,2})(\+)?$/.exec(n)
    if (num) {
      const words = (this.vars.get('__args') || '').split(/\s+/).filter(Boolean)
      const k = Number(num[1]) - 1
      return num[2] ? words.slice(k).join(' ') : words[k] || ''
    }
    // option values and variables
    if (this.vars.has(n)) return this.vars.get(n)!
    const dot = /^([a-z0-9_]+)\.(name|handle|mention)$/.exec(n)
    if (dot && this.vars.has('__p:' + dot[1])) {
      const p = JSON.parse(this.vars.get('__p:' + dot[1])!) as ZtsPerson
      return dot[2] === 'name' ? p.name : dot[2] === 'handle' ? p.handle || '' : '@' + (p.handle || p.name)
    }
    // not a block: leave it as it was typed
    return '{' + b.n + (b.p ? '(' + this.ev(b.p) + ')' : '') + (b.v ? ':' + this.ev(b.v) : '') + '}'
  }
}
const truthy = (s: string) => !!s && !/^(false|no|0|off|null|none)$/i.test(s.trim())

/** commands/<name>.zts → name */
export const fileName = (path: string) => (/^[a-z]+\/([a-z0-9_-]+)\.zts$/.exec(path) || [])[1] || ''
export const fileKind = (path: string) => (/^(commands|buttons|events|lib)\//.exec(path) || [])[1] as 'commands' | 'buttons' | 'events' | 'lib' | undefined

/** what a bot's files offer: commands (with aliases), message triggers, join event */
export function describe(files: ZtsFile[]) {
  const commands: { name: string; about: string; options: ZtsOption[]; aliases: string[]; usage: string; reply: string }[] = []
  let triggers: { words: string[]; match: ZtsMeta['match'] } | null = null
  let join = false
  for (const f of files) {
    const kind = fileKind(f.path)
    const { meta } = parseMeta(f.body)
    if (kind === 'commands') { const name = fileName(f.path); commands.push({ name, about: meta.about, options: meta.options, aliases: meta.aliases, usage: usage(name, meta), reply: meta.reply }) }
    if (f.path === 'events/message.zts') triggers = { words: meta.triggers, match: meta.match }
    if (f.path === 'events/join.zts') join = true
  }
  return { commands, triggers, join }
}

/** does a chat message set off the bot's triggers? */
export function triggered(msg: string, t: { words: string[]; match: ZtsMeta['match'] } | null): boolean {
  if (!t || !t.words.length) return false
  const m = msg.toLowerCase().trim()
  return t.words.some((w) => {
    if (t.match === 'exact') return m === w
    if (t.match === 'start') return m.startsWith(w)
    if (t.match === 'anywhere') return m.includes(w)
    return new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])').test(m)
  })
}

/** check a file before saving: header problems, broken blocks, unknown files */
export function checkFile(path: string, body: string): string[] {
  const errs: string[] = []
  if (!/^(commands|buttons|lib)\/[a-z0-9_-]{1,24}\.zts$/.test(path) && !/^events\/(join|message)\.zts$/.test(path)) errs.push('Files go in commands/, buttons/, lib/ or events/ (join.zts, message.zts), named with small letters, numbers, - or _')
  if (new TextEncoder().encode(body).length > LIMITS.fileBytes) errs.push(`Files are ${LIMITS.fileBytes} bytes max`)
  const { meta, script, errors } = parseMeta(body)
  errs.push(...errors)
  if (fileKind(path) === 'commands' && RESERVED.has(fileName(path))) errs.push(`/${fileName(path)} is one of ZeeT's own commands. Pick another name`)
  for (const al of meta.aliases) if (RESERVED.has(al)) errs.push(`Alias /${al} is one of ZeeT's own commands`)
  if (path === 'events/message.zts' && !meta.triggers.length) errs.push('events/message.zts needs "triggers: word, another word" in its header')
  let open = 0
  for (const c of script.replace(/\\[{}]/g, '')) { if (c === '{') open++; if (c === '}') open-- }
  if (open !== 0) errs.push(open > 0 ? `${open} "{" without a "}"` : `${-open} "}" without a "{"`)
  const known = new Set([...BLOCKS.map((b) => b.name), ...Object.keys(ALIAS), 'lb', 'rb', 'me.name', 'me.handle', 'me.mention', 'target.name', 'target.handle', 'target.mention', 'room.name', 'bot.name', 'user', 'i', 'wait', 'set', 'let'])
  const vars = new Set<string>(meta.options.map((o) => o.name))
  for (const m of script.matchAll(/\{(?:=|set|let|default)\(([a-z0-9_]+)\)/gi)) vars.add(m[1].toLowerCase())
  for (const m of script.matchAll(/\{([A-Za-z0-9_.+\-=!?/#@]+)[(:}]/g)) {
    const n = m[1].toLowerCase()
    if (known.has(n) || vars.has(n) || /^\d{1,2}\+?$/.test(n) || vars.has(n.split('.')[0])) continue
    errs.push(`{${n}} isn't a block or a variable (it will show up as typed)`)
    if (errs.length > 12) break
  }
  if (!isClean(body)) errs.push('Some words in here aren\'t allowed on ZeeT')
  return errs
}

/** run one file. For commands, args are parsed against the header's options. */
export function run(ctx: ZtsCtx, path: string): ZtsOut {
  const f = ctx.files.find((x) => x.path === path)
  if (!f) { const o = emptyOut(); o.error = 'No file ' + path; return o }
  const { meta, script } = parseMeta(f.body)
  const name = fileName(path)
  const R = new Runner(ctx, path, name, meta)
  const out = R.out
  out.only = meta.reply === 'only-me'
  out.card.title = fileKind(path) === 'commands' ? '/' + name : ''
  out.card.icon = meta.icon || ''
  out.card.theme = meta.theme || ''
  R.vars.set('__args', (ctx.args || '').slice(0, 500))
  try {
    if (!R.allowed(meta.who === 'roomowner' ? 'roomowner' : meta.who)) throw new Halt(meta.who === 'owner' ? "Only the bot's owner can use this" : `Only ${meta.who} can use /${name}`, true)
    if (fileKind(path) === 'commands') {
      const a = parseArgs(name, meta, ctx.args || '', ctx.people || [])
      if ('error' in a && a.error) throw new Halt(a.error, true)
      for (const o of meta.options) R.vars.set(o.name, '')
      if ('values' in a && a.values) {
        for (const [k, v] of Object.entries(a.values)) R.vars.set(k, v)
        for (const [k, p] of Object.entries(a.persons!)) R.vars.set('__p:' + k, JSON.stringify(p))
        const firstPerson = meta.options.find((o) => o.type === 'person' && a.persons![o.name])
        if (firstPerson) R.vars.set('__target', JSON.stringify(a.persons![firstPerson.name]))
      }
      if (!R.vars.has('__target')) { // an @mention anywhere counts as the target
        const at = /@([a-z0-9_]{2,30})/i.exec(ctx.args || '')
        const p = at ? findPerson(at[1], ctx.people || []) : null
        if (p) R.vars.set('__target', JSON.stringify(p))
      }
      const uk = 'c:uses:' + name
      const uses = (Number(ctx.memory.get(uk)) || 0) + 1
      R.vars.set('__uses', String(uses))
      ctx.memory.set(uk, String(uses)); R.dirty.add(uk)
    }
    if (meta.cooldown) R.cooldown('me', dur(meta.cooldown)!, null)
    out.card.text = R.ev(parse(script))
  } catch (e) {
    if (e instanceof Halt) {
      if (e.msg !== null) { out.card.text = e.msg; if (e.only) { out.only = true; out.buttons = []; out.menu = null; out.ask = null; out.poll = null } }
      else out.card.text = e.text
    } else {
      out.error = (e as Error).message || 'Script error'
    }
  }
  out.card.text = clean(out.card.text.replace(/\n{3,}/g, '\n\n').trim()).slice(0, LIMITS.text)
  out.card.title = clean(out.card.title)
  out.card.fields = out.card.fields.map((x) => ({ name: clean(x.name), value: clean(x.value) }))
  out.card.footer = clean(out.card.footer)
  out.buttons = out.buttons.map((x) => ({ ...x, label: clean(x.label) }))
  if (out.menu) out.menu.options = out.menu.options.map(clean)
  if (out.poll) out.poll = { q: clean(out.poll.q), options: out.poll.options.map(clean) }
  out.dm = out.dm.map(clean)
  if (!out.card.text && !out.card.fields.length && !out.buttons.length && !out.menu && !out.ask && !out.poll && !out.error) out.silent = true
  out.dirty = [...R.dirty]
  out.removed = [...R.removed]
  out.steps = R.steps
  return out
}
