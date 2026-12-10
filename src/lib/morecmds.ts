// The big command pack: polls, party games, stats, fun text, tools, stickers and GIFs.
// Everything here runs on your phone; cards go out through the same post/local path as the other commands.
// Keep all of it kid-safe: ZeeT has younger users.
import { sb } from './supabase'
import { app } from './app'
import { levelFor } from './theme'
import type { CmdDef, SlashCtx, GameCard, Person } from './commands'
import { makeCheck, answerOpen } from './botgames'
import { findSticker, ALL_STICKERS, searchGifs } from '../ui/Media'

export const MORE: CmdDef[] = [
  // polls
  { name: 'poll', args: 'question | a | b | c', about: 'Start a poll (up to 6 options)', group: 'Polls' },
  { name: 'yesno', args: '<question>', about: 'Quick yes or no poll', group: 'Polls' },
  { name: 'rate', args: '<thing>', about: 'The bot rates it out of 10', group: 'Polls' },
  { name: 'pick', args: 'a | b | c', about: 'The bot picks one for you', group: 'Polls' },
  { name: 'random', args: '[min] [max]', about: 'A random number', group: 'Polls' },
  // games
  { name: 'trivia', about: 'A trivia question (answer with /answer)', group: 'Games' },
  { name: 'answer', args: '<a|b|c|d>', about: 'Answer the trivia question', group: 'Games' },
  { name: 'wyr', about: 'Would you rather…', group: 'Games' },
  { name: 'truth', about: 'A truth question', group: 'Games' },
  { name: 'dare', about: 'A (safe) dare', group: 'Games' },
  { name: 'nhie', about: 'Never have I ever…', group: 'Games' },
  { name: 'hottake', about: 'A hot take to argue about', group: 'Games' },
  { name: 'riddle', about: 'A riddle (/reveal for the answer)', group: 'Games' },
  { name: 'reveal', about: 'Show the riddle answer', group: 'Games' },
  { name: 'scramble', about: 'Unscramble the word first (/unscramble)', group: 'Games' },
  { name: 'unscramble', args: '<word>', about: 'Guess the scrambled word', group: 'Games' },
  { name: 'guess', args: '[number]', about: 'Guess my number 1–100', group: 'Games' },
  { name: 'rps', args: 'rock|paper|scissors', about: 'Rock paper scissors vs the bot', group: 'Games' },
  { name: 'slots', about: 'Spin the slots (just for fun)', group: 'Games' },
  { name: 'emojiquiz', about: 'Guess the movie from emoji (/reveal)', group: 'Games' },
  // stats
  { name: 'stats', args: '[@name]', about: 'Level, aura, streak and more', group: 'Stats' },
  { name: 'level', args: '[@name]', about: 'Level and XP to the next one', group: 'Stats' },
  { name: 'streak', args: '[@name]', about: 'Active streak and best ever', group: 'Stats' },
  { name: 'top', about: 'Your gang ranked by aura', group: 'Stats' },
  { name: 'whois', args: '@name', about: 'Quick card about someone', group: 'Stats' },
  { name: 'time', about: 'Hours you spent hanging out', group: 'Stats' },
  { name: 'gang', about: 'Who in your gang is online', group: 'Stats' },
  // fun
  { name: 'compliment', args: '[@name]', about: 'Say something nice', group: 'Fun' },
  { name: 'roast', args: '[@name]', about: 'A friendly roast', group: 'Fun' },
  { name: 'hype', args: '[@name]', about: 'Gas someone up', group: 'Fun' },
  { name: 'joke', about: 'A joke', group: 'Fun' },
  { name: 'fact', about: 'A fun fact', group: 'Fun' },
  { name: 'fortune', about: 'Your fortune', group: 'Fun' },
  { name: 'quote', about: 'Words to live by', group: 'Fun' },
  { name: 'vibe', args: '[@name]', about: 'Read the vibe', group: 'Fun' },
  { name: 'iq', args: '[@name]', about: 'Totally scientific IQ test', group: 'Fun' },
  { name: 'aurafarm', about: 'Farm some (fake) aura', group: 'Fun' },
  { name: 'mock', args: '<text>', about: 'sAy It LiKe ThIs', group: 'Fun' },
  { name: 'clap', args: '<text>', about: 'Say 👏 it 👏 like 👏 this', group: 'Fun' },
  { name: 'reverse', args: '<text>', about: 'siht ekil ti yaS', group: 'Fun' },
  { name: 'lenny', about: '( ͡° ͜ʖ ͡°)', group: 'Fun' },
  { name: 'tableflip', about: '(╯°□°)╯︵ ┻━┻', group: 'Fun' },
  { name: 'unflip', about: '┬─┬ノ( º _ ºノ)', group: 'Fun' },
  // tools
  { name: 'calc', args: '<math>', about: 'Do some math', group: 'Tools' },
  { name: 'countdown', args: '<seconds>', about: 'Count down out loud', group: 'Tools' },
  { name: 'choose', args: 'a or b', about: 'Same as /pick', group: 'Tools' },
  // media
  { name: 'sticker', args: '<name>', about: 'Send a ZeeT sticker', group: 'Stickers & GIFs' },
  { name: 'stickers', about: 'Every ZeeT sticker name', group: 'Stickers & GIFs' },
  { name: 'gif', args: '<search>', about: 'Send a GIF', group: 'Stickers & GIFs' },
]

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1))
/** the same answer for the same thing all day (so /rate pizza doesn't flip-flop) */
function daySeed(s: string, mod: number) {
  let h = 2166136261
  for (const c of s.toLowerCase() + new Date().toDateString()) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return Math.abs(h) % mod
}

// ---------------------------------------------------------------- content
const TRIVIA: [string, string[], number][] = [
  ['What planet is known as the Red Planet?', ['Venus', 'Mars', 'Jupiter', 'Mercury'], 1],
  ['How many legs does a spider have?', ['6', '8', '10', '12'], 1],
  ['What is the largest ocean on Earth?', ['Atlantic', 'Indian', 'Arctic', 'Pacific'], 3],
  ['What gas do plants breathe in?', ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], 2],
  ['How many minutes are in a day?', ['1,440', '1,240', '2,400', '960'], 0],
  ['What is the fastest land animal?', ['Lion', 'Horse', 'Cheetah', 'Greyhound'], 2],
  ['Which shape has 6 sides?', ['Pentagon', 'Hexagon', 'Octagon', 'Heptagon'], 1],
  ['What is frozen water called?', ['Steam', 'Ice', 'Dew', 'Fog'], 1],
  ['What is the capital of Japan?', ['Osaka', 'Kyoto', 'Tokyo', 'Seoul'], 2],
  ['How many players are on a soccer team on the field?', ['9', '10', '11', '12'], 2],
  ['What is the biggest planet in our solar system?', ['Saturn', 'Jupiter', 'Neptune', 'Earth'], 1],
  ['Which animal is known as the king of the jungle?', ['Tiger', 'Elephant', 'Lion', 'Gorilla'], 2],
  ['What do bees make?', ['Milk', 'Honey', 'Silk', 'Wax only'], 1],
  ['How many continents are there?', ['5', '6', '7', '8'], 2],
  ['What is 12 × 12?', ['124', '144', '132', '156'], 1],
  ['Which is the longest river in the world (by most counts)?', ['Amazon', 'Nile', 'Yangtze', 'Mississippi'], 1],
  ['What color do you get mixing blue and yellow?', ['Purple', 'Orange', 'Green', 'Brown'], 2],
  ['How many hearts does an octopus have?', ['1', '2', '3', '4'], 2],
  ['What is the hardest natural material?', ['Gold', 'Iron', 'Diamond', 'Quartz'], 2],
  ['Which planet has the famous rings?', ['Mars', 'Saturn', 'Venus', 'Mercury'], 1],
  ['What do you call a baby kangaroo?', ['Cub', 'Joey', 'Kid', 'Pup'], 1],
  ['How many sides does a triangle have?', ['2', '3', '4', '5'], 1],
  ['What is the main language spoken in Brazil?', ['Spanish', 'Portuguese', 'French', 'English'], 1],
  ['Which organ pumps blood around your body?', ['Lungs', 'Brain', 'Heart', 'Liver'], 2],
  ['What is H2O?', ['Salt', 'Water', 'Sugar', 'Air'], 1],
  ['How many days are in a leap year?', ['364', '365', '366', '367'], 2],
  ['Which bird is a symbol of peace?', ['Eagle', 'Dove', 'Crow', 'Parrot'], 1],
  ['What is the tallest animal?', ['Elephant', 'Giraffe', 'Moose', 'Camel'], 1],
  ['In which game do you shout "checkmate"?', ['Checkers', 'Chess', 'Go', 'Monopoly'], 1],
  ['How many strings does a standard guitar have?', ['4', '5', '6', '8'], 2],
]
const WYR = [
  'be able to fly or be invisible?', 'have unlimited pizza or unlimited tacos?', 'live in a treehouse or an underwater dome?',
  'only whisper or only shout forever?', 'have a pet dragon or a pet unicorn?', 'never use a phone again or never play games again?',
  'be the best gamer in the world or the best athlete?', 'have super speed or super strength?', 'talk to animals or speak every language?',
  'always be 10 minutes late or 20 minutes early?', 'live without music or without movies?', 'go to the past or the future?',
  'have a rewind button or a pause button for life?', 'be famous on YouTube or famous for sports?', 'eat only sweet or only salty food?',
  'have no homework ever or no chores ever?', 'be a wizard or a superhero?', 'explore space or the deep ocean?',
  'have 1000 friends online or 3 best friends IRL?', 'never be cold or never be hot?', 'have a robot butler or a self-driving car?',
  'win the lottery or find a hidden treasure?', 'be stuck in a game you love or a movie you love?', 'have cat ears or a dog tail?',
  'only wear one color forever or never pick your clothes?', 'have the ZeeT Bot as a real robot or a real pet?',
]
const TRUTH = [
  "What's the most embarrassing song you secretly love?", "What's your weirdest food combo?", 'Who in this chat would survive a zombie apocalypse?',
  "What's the funniest thing that happened to you this week?", "What's a skill you wish you had?", 'What was your worst haircut?',
  "What's the last thing you searched online?", "What's your most-used emoji?", "What's a show you've rewatched way too many times?",
  "What's your biggest pet peeve?", "What's something you're lowkey proud of?", 'What app do you open first in the morning?',
  "What's the silliest thing you were scared of as a kid?", "Who's your favorite game character and why?", "What's one thing you'd change about school or work?",
  "What's your go-to excuse for being late?", "What's the best gift you ever got?", 'If you could swap lives with someone for a day, who?',
  "What's a food you pretend to like?", "What's your dream job?", "What's your hidden talent?",
]
const DARE = [
  'Send the 5th photo in your gallery (if it is safe to share).', 'Type your next message with your eyes closed.', 'Do 10 jumping jacks and report back.',
  'Talk like a pirate for the next 3 messages.', 'Change your status to something the chat picks.', 'Send a voice note singing one line of any song.',
  'Use only emoji for your next 3 messages.', 'Do your best impression of someone in this chat (keep it nice).', 'Write a 4-line poem about the last thing you ate.',
  'Compliment everyone in this chat.', 'Say the alphabet backwards as fast as you can (voice note).', "Send your most recent screenshot (if it's safe).",
  'Talk in ALL CAPS for 2 minutes.', 'Invent a new dance move and describe it.', 'Rate everyone’s profile pic out of 10 (nicely).',
  'Tell the chat your favorite joke.', 'Do your best animal noise in a voice note.', 'Spell your name with your nose on the keyboard.',
]
const NHIE = [
  'fallen asleep in class or a meeting.', 'stayed up all night gaming.', 'laughed so hard I cried.', 'sent a message to the wrong person.',
  'forgotten my own password.', 'tripped in front of a crowd.', 'eaten food off the floor.', 'pretended to be sick to skip something.',
  "binge-watched a whole season in one day.", 'talked to my pet like a person.', 'broken a bone.', 'won a game by total luck.',
  'sung in the shower super loud.', 'gotten lost in my own town.', 'rage quit a game.', 'waved back at someone who wasn’t waving at me.',
  'burned toast.', 'been on TV.', 'met someone famous.', 'used a phone in the bathroom.',
]
const HOTTAKES = [
  'Pineapple belongs on pizza.', 'Cereal is a soup.', 'Cats are better than dogs.', 'Mobile games count as real gaming.', 'Breakfast is the best meal.',
  'Summer is overrated.', 'Sequels are usually better.', 'Hot dogs are sandwiches.', 'Water is the best drink.', 'Homework should be banned.',
  'Morning people have it figured out.', 'Ketchup on eggs is elite.', 'Dark mode is the only mode.', 'Text is better than calling.', 'Socks with sandals are fine.',
  'Movie theaters are better than streaming.', 'Rain is the best weather.', 'Chocolate ice cream beats vanilla.',
]
const RIDDLES: [string, string][] = [
  ['What has keys but can’t open locks?', 'A piano'], ['What gets wetter the more it dries?', 'A towel'], ['What has hands but can’t clap?', 'A clock'],
  ['What can you catch but not throw?', 'A cold'], ['What has a neck but no head?', 'A bottle'], ['What goes up but never comes down?', 'Your age'],
  ['What has one eye but can’t see?', 'A needle'], ['What can travel around the world while staying in a corner?', 'A stamp'],
  ['The more you take, the more you leave behind. What are they?', 'Footsteps'], ['What has many teeth but can’t bite?', 'A comb'],
  ['What is full of holes but still holds water?', 'A sponge'], ['What runs but never walks?', 'Water'], ['What has a thumb and four fingers but isn’t alive?', 'A glove'],
  ['What building has the most stories?', 'A library'], ['What can you break without touching it?', 'A promise'], ['What has legs but doesn’t walk?', 'A table'],
]
const EMOJI_QUIZ: [string, string][] = [
  ['🦁👑', 'The Lion King'], ['🧊❄️👸', 'Frozen'], ['🕷️🧑', 'Spider-Man'], ['🐠🔍', 'Finding Nemo'], ['🧸🤠🚀', 'Toy Story'],
  ['🦖🏝️', 'Jurassic Park'], ['🧙‍♂️💍🌋', 'The Lord of the Rings'], ['🐼🥋', 'Kung Fu Panda'], ['🏠🎈👴', 'Up'], ['🐀👨‍🍳', 'Ratatouille'],
  ['🚗⚡', 'Cars'], ['👻🚫', 'Ghostbusters'], ['🦇🧔', 'Batman'], ['🐟🦈😀', 'Shark Tale'], ['🧞‍♂️🪔', 'Aladdin'], ['🤖🌱🚀', 'WALL-E'],
]
const WORDS = ['pizza', 'gamer', 'planet', 'rocket', 'dragon', 'castle', 'jungle', 'school', 'summer', 'banana', 'pirate', 'wizard', 'monkey', 'guitar',
  'cookie', 'zombie', 'garden', 'puzzle', 'turtle', 'thunder', 'crystal', 'penguin', 'volcano', 'kitchen', 'diamond', 'blanket', 'popcorn', 'unicorn',
  'library', 'bicycle', 'rainbow', 'pyramid', 'dolphin', 'hamster', 'sandwich', 'trampoline', 'spaceship', 'snowflake', 'skateboard', 'lighthouse']
const COMPLIMENTS = ['is genuinely one of a kind', 'has main character energy', 'makes every chat better', 'has elite taste', 'is smarter than they let on',
  'is the definition of goated', 'has the best laugh', 'is lowkey the funniest one here', 'is always there for the gang', 'has aura you can’t buy in the shop',
  'is built different (in a good way)', 'is the reason the vibes are immaculate', 'never misses', 'is a certified W', 'makes hard things look easy']
const ROASTS = ['types like their keyboard owes them money', 'still says "brb" and never comes back', 'has 47 tabs open and knows none of them',
  'thinks "5 more minutes" is a unit of time', 'loads slower than school wifi', 'has the rizz of a microwave', 'got lost in a straight hallway',
  'claps when the plane lands', 'reads the terms and conditions for fun', 'is the human version of a loading screen', 'puts the milk in before the cereal',
  'still hasn’t beaten the tutorial', 'has a playlist that’s just one song on repeat', 'laughs at their own jokes first']
const HYPES = ['is about to go CRAZY', 'is HIM / HER / THEM, no debate', 'just unlocked god mode', 'has aura levels off the charts', 'cannot be stopped today',
  'is cooking and the kitchen is ON FIRE', 'is the GOAT and the whole chat knows it', 'is on a W streak nobody can break', 'just hit legendary status']
const JOKES = ['Why did the scarecrow win an award? He was outstanding in his field.', 'Why don’t skeletons fight? They don’t have the guts.',
  'What do you call a sleeping dinosaur? A dino-snore.', 'Why did the math book look sad? It had too many problems.', 'What do you call cheese that isn’t yours? Nacho cheese.',
  'Why can’t a bicycle stand up? It’s two tired.', 'What do you call a fake noodle? An impasta.', 'How do you organize a space party? You planet.',
  'Why did the gamer bring a ladder? To reach the next level.', 'What did the ocean say to the beach? Nothing, it just waved.',
  'Why are ghosts bad liars? You can see right through them.', 'What do you call a bear with no teeth? A gummy bear.', 'Why did the cookie go to the doctor? It felt crummy.',
  'What has ears but can’t hear? A cornfield.', 'Why did the phone wear glasses? It lost its contacts.', 'What do you call a dog magician? A labracadabrador.',
  'Why did the computer go to the doctor? It had a virus.', 'What’s a robot’s favorite snack? Computer chips.']
const FACTS = ['Octopuses have three hearts.', 'Honey never spoils. Edible honey has been found in ancient Egyptian tombs.', 'Bananas are berries, but strawberries aren’t.',
  'A day on Venus is longer than its year.', 'Sharks existed before trees.', 'Wombat poop is cube-shaped.', 'Sea otters hold hands while they sleep.',
  'The Eiffel Tower can grow about 15 cm taller in summer.', 'A group of flamingos is called a flamboyance.', 'Cows have best friends.',
  'There are more stars in the universe than grains of sand on Earth.', 'Butterflies taste with their feet.', 'Your nose can remember about 50,000 smells.',
  'The first video game is often said to be from 1958: Tennis for Two.', 'Koalas sleep up to 22 hours a day.', 'Snails can sleep for up to 3 years.',
  'An astronaut’s footprints on the Moon can last millions of years.', 'Pineapples take about two years to grow.']
const FORTUNES = ['A big W is coming your way this week.', 'Someone in this chat is about to make your day.', 'Your next game will be legendary.',
  'Today is a great day to try something new.', 'Your aura is about to level up.', 'A surprise is waiting for you soon.', 'Good vibes follow you today.',
  'You will find something you lost.', 'Your hard work is about to pay off.', 'Say yes to the next fun plan.', 'The stars say: drink some water.',
  'Lucky number today: ' + rnd(1, 99) + '.', 'Someone is thinking about you right now.', 'You’re about to laugh really hard.']
const QUOTES = ['Stay humble, stay hungry, stay hydrated.', 'Main characters don’t skip the boring chapters.', 'A W is a W, no matter how small.',
  'You miss 100% of the shots you don’t take, so shoot your shot.', 'Be the vibe you want to see in the chat.', 'Every expert was once a noob.',
  'Rest is part of the grind.', 'Kindness is the rarest drop in the game.', 'Lock in quietly, celebrate loudly.', 'Your only competition is who you were yesterday.',
  'Small steps still move you forward.', 'Don’t compare your chapter 1 to someone’s chapter 20.']
const VIBES = ['immaculate', 'chaotic good', 'sleepy but iconic', 'main character', 'lowkey legendary', 'cozy', 'unhinged (affectionate)', 'goated', 'mysterious',
  'golden retriever energy', 'black cat energy', 'certified chill', 'hyper', 'big brain', 'snack-motivated']
const SLOTS = ['🍒', '🍋', '🔔', '⭐', '💎', '👑', '🍀']

// per-chat game state (trivia / riddle / scramble / number guess), kept on this phone
type Pending = { trivia?: { q: string; opts: string[]; a: number }; riddle?: string; scramble?: string; guess?: { n: number; tries: number }; emoji?: string }
const pending = new Map<string, Pending>()
const key = (ctx: SlashCtx) => ctx.roomId ? 'room:' + ctx.roomId : 'dm:' + (ctx.friendId || '')
const st = (ctx: SlashCtx) => { const k = key(ctx); if (!pending.has(k)) pending.set(k, {}); return pending.get(k)! }
function shuffleWord(w: string) {
  let s = w
  for (let i = 0; i < 10 && s === w; i++) s = w.split('').sort(() => Math.random() - 0.5).join('')
  return s
}

// a tiny safe calculator: numbers, + - * / % ^ ( ) and decimals, nothing else
function calc(src: string): number | null {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '')
  if (!/^[\d.+\-*/%^()]+$/.test(s) || s.length > 80) return null
  let i = 0
  const num = (): number => {
    if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') throw 0; i++; return v }
    if (s[i] === '-') { i++; return -num() }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0])
  }
  const pow = (): number => { const b = num(); if (s[i] === '^') { i++; return Math.pow(b, pow()) } return b }
  const term = (): number => { let v = pow(); while (s[i] === '*' || s[i] === '/' || s[i] === '%') { const o = s[i++]; const r = pow(); v = o === '*' ? v * r : o === '/' ? v / r : v % r } return v }
  const expr = (): number => { let v = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const r = term(); v = o === '+' ? v + r : v - r } return v }
  try { const v = expr(); return i === s.length && Number.isFinite(v) ? v : null } catch { return null }
}

type Helpers = {
  say: (c: Omit<GameCard, 'bot'>) => void
  pub: (c: Omit<GameCard, 'bot'>) => Promise<void> | void
  myName: string
  target: Person | null
  xp: () => void
}

/** runs one of the commands above; returns false if it isn't one of ours */
export async function runMore(cmd: string, rest: string, ctx: SlashCtx, h: Helpers): Promise<boolean> {
  const { say, pub, myName, target, xp } = h
  const who = target?.name || (ctx.friendId ? ctx.people.find((p) => p.id === ctx.friendId)?.name : '') || myName
  const opts = (t: string) => t.split(/\s*\|\s*|\s+or\s+|\s*,\s*/i).map((x) => x.trim()).filter(Boolean)
  switch (cmd) {
    // ------------------------------------------------ polls
    case 'poll':
    case 'yesno': {
      const parts = cmd === 'yesno' ? [rest, 'Yes', 'No'] : rest.split('|').map((x) => x.trim()).filter(Boolean)
      if (!parts[0] || parts.length < 3) {
        say({ title: 'Poll', text: cmd === 'yesno' ? 'Try /yesno pizza tonight?' : 'Try /poll Best snack? | chips | cookies | fruit', icon: 'bar-chart' })
        return true
      }
      if (!ctx.poll) { say({ title: 'Poll', text: "Polls don't work here yet", icon: 'bar-chart' }); return true }
      await ctx.poll(parts[0].slice(0, 140), parts.slice(1, 7).map((o) => o.slice(0, 60)))
      xp()
      return true
    }
    case 'rate': {
      if (!rest) { say({ title: 'Rate', text: 'Try /rate my outfit', icon: 'star' }); return true }
      const n = daySeed(rest, 11)
      await pub({ title: 'Rate', text: `${rest.slice(0, 80)}: ${n}/10 ${n >= 9 ? '(goated)' : n >= 7 ? '(W)' : n >= 4 ? '(mid)' : '(L)'}`, icon: 'star' })
      xp()
      return true
    }
    case 'pick':
    case 'choose': {
      const o = opts(rest)
      if (o.length < 2) { say({ title: 'Pick', text: 'Give me choices: /pick pizza | tacos | sushi', icon: 'dices' }); return true }
      await pub({ title: 'The bot picks', text: `Out of ${o.join(', ')}: ${pick(o)}`, icon: 'dices' })
      xp()
      return true
    }
    case 'random': {
      const [a, b] = rest.split(/\s+/).map((x) => parseInt(x)).filter((x) => !isNaN(x))
      const lo = b !== undefined ? Math.min(a, b) : 1, hi = b !== undefined ? Math.max(a, b) : a || 100
      await pub({ title: 'Random', text: `${myName} got ${rnd(lo, Math.min(hi, 1e9))} (${lo}–${hi})`, icon: 'dices' })
      return true
    }
    // ------------------------------------------------ games
    case 'trivia': {
      const [q, o, a] = pick(TRIVIA)
      st(ctx).trivia = { q, opts: o, a }
      await pub({ title: 'Trivia', text: `${q}\nA) ${o[0]}  B) ${o[1]}  C) ${o[2]}  D) ${o[3]}\nAnswer with /answer a, b, c or d`, icon: 'brain', check: await makeCheck('trivia', o[a], o) })
      return true
    }
    case 'answer': {
      if (ctx.recent) { // shared questions: anyone here can answer, and a solved one stays solved
        st(ctx).trivia = undefined
        if (!(await answerOpen(['trivia', 'quiz'], rest, ctx, { say, pub, myName, xp }))) say({ title: 'Nothing to answer', text: 'No open question. Start one with /trivia', icon: 'brain' })
        return true
      }
      const t = st(ctx).trivia
      if (!t) { say({ title: 'Trivia', text: 'No question yet. Start one with /trivia', icon: 'brain' }); return true }
      const i = 'abcd'.indexOf(rest.trim().toLowerCase()[0] || '')
      const byText = t.opts.findIndex((o) => o.toLowerCase() === rest.trim().toLowerCase())
      const g = i >= 0 ? i : byText
      if (g < 0) { say({ title: 'Trivia', text: 'Answer with /answer a, b, c or d', icon: 'brain' }); return true }
      const right = g === t.a
      if (right) st(ctx).trivia = undefined
      await pub({ title: right ? 'Trivia: correct!' : 'Trivia: nope', text: right ? `${myName} got it: ${t.opts[t.a]}` : `${myName} said ${t.opts[g]}. Try again`, icon: right ? 'trophy' : 'x' })
      if (right) xp()
      return true
    }
    case 'wyr':
      await pub({ title: 'Would you rather', text: 'Would you rather ' + pick(WYR), icon: 'split' })
      return true
    case 'truth':
      await pub({ title: 'Truth', text: (target ? target.name + ': ' : '') + pick(TRUTH), icon: 'message-circle' })
      return true
    case 'dare':
      await pub({ title: 'Dare', text: (target ? target.name + ': ' : '') + pick(DARE), icon: 'flame' })
      return true
    case 'nhie':
      await pub({ title: 'Never have I ever', text: 'Never have I ever ' + pick(NHIE), icon: 'hand' })
      return true
    case 'hottake':
      await pub({ title: 'Hot take', text: pick(HOTTAKES) + '\nAgree or disagree?', icon: 'flame' })
      return true
    case 'riddle': {
      const [q, a] = pick(RIDDLES)
      st(ctx).riddle = a
      await pub({ title: 'Riddle', text: q + '\n(/reveal for the answer)', icon: 'circle-help' })
      return true
    }
    case 'emojiquiz': {
      const [e, a] = pick(EMOJI_QUIZ)
      st(ctx).emoji = a
      await pub({ title: 'Emoji quiz', text: `What movie is this? ${e}\n(/reveal for the answer)`, icon: 'film' })
      return true
    }
    case 'reveal': {
      const s = st(ctx)
      const a = s.riddle || s.emoji || (s.scramble ? 'The word was ' + s.scramble : '')
      if (!a) { say({ title: 'Reveal', text: 'Nothing to reveal. Try /riddle or /emojiquiz', icon: 'eye' }); return true }
      s.riddle = s.emoji = s.scramble = undefined
      await pub({ title: 'The answer', text: a, icon: 'eye' })
      return true
    }
    case 'scramble': {
      const w = pick(WORDS)
      st(ctx).scramble = w
      await pub({ title: 'Scramble', text: `Unscramble this: ${shuffleWord(w).toUpperCase()}\nFirst to /unscramble it wins`, icon: 'shuffle', check: await makeCheck('scramble', w) })
      return true
    }
    case 'unscramble': {
      if (ctx.recent) { // shared questions: anyone here can answer, and a solved one stays solved
        st(ctx).scramble = undefined
        if (!(await answerOpen(['scramble'], rest, ctx, { say, pub, myName, xp }))) say({ title: 'Nothing to answer', text: 'Nothing to unscramble. Start one with /scramble', icon: 'brain' })
        return true
      }
      const w = st(ctx).scramble
      if (!w) { say({ title: 'Scramble', text: 'Start one with /scramble', icon: 'shuffle' }); return true }
      if (rest.trim().toLowerCase() === w) {
        st(ctx).scramble = undefined
        await pub({ title: 'Scramble: solved!', text: `${myName} got it: ${w.toUpperCase()}`, icon: 'trophy' })
        xp()
      } else say({ title: 'Scramble', text: `Not ${rest.trim() || 'that'}. Keep trying`, icon: 'shuffle' })
      return true
    }
    case 'guess': {
      const s = st(ctx)
      const n = parseInt(rest)
      if (!s.guess || isNaN(n)) {
        s.guess = { n: rnd(1, 100), tries: 0 }
        say({ title: 'Guess my number', text: "I'm thinking of a number from 1 to 100. Guess with /guess 50", icon: 'hash' })
        return true
      }
      s.guess.tries++
      if (n === s.guess.n) {
        const t = s.guess.tries
        s.guess = undefined
        await pub({ title: 'Guess my number', text: `${myName} guessed it in ${t} ${t === 1 ? 'try' : 'tries'}${t <= 5 ? '. Big brain' : ''}`, icon: 'trophy' })
        xp()
      } else say({ title: 'Guess my number', text: `${n} is too ${n < s.guess.n ? 'low' : 'high'}. Try ${s.guess.tries} so far`, icon: 'hash' })
      return true
    }
    case 'rps': {
      const m = ['rock', 'paper', 'scissors'], you = m.findIndex((x) => x.startsWith(rest.trim().toLowerCase().slice(0, 1)) && rest.trim())
      if (you < 0) { say({ title: 'Rock paper scissors', text: 'Pick one: /rps rock, /rps paper or /rps scissors', icon: 'hand' }); return true }
      const bot = rnd(0, 2), res = (you - bot + 3) % 3
      await pub({ title: 'Rock paper scissors', text: `${myName}: ${m[you]} vs bot: ${m[bot]}. ${res === 0 ? 'Tie' : res === 1 ? myName + ' wins' : 'The bot wins'}`, icon: 'hand' })
      return true
    }
    case 'slots': {
      const r = [pick(SLOTS), pick(SLOTS), pick(SLOTS)]
      const win = r[0] === r[1] && r[1] === r[2], two = r[0] === r[1] || r[1] === r[2] || r[0] === r[2]
      await pub({ title: 'Slots', text: `${r.join(' | ')}\n${win ? 'JACKPOT! (bragging rights only)' : two ? 'So close' : 'No luck. Spin again'}`, icon: 'dices' })
      return true
    }
    // ------------------------------------------------ stats
    case 'stats':
    case 'level':
    case 'streak':
    case 'whois':
    case 'time': {
      const id = target?.id || app.get().userId
      const { data: p } = await sb.from('zt_profiles').select('display_name, handle, xp, points, active_streak, best_streak, msgs_sent, mins_workout, mins_study, mins_gaming, mins_chill, created_at, pronouns, about, status_text').eq('id', id).maybeSingle()
      if (!p) { say({ title: 'Stats', text: "Can't see their stats", icon: 'bar-chart' }); return true }
      const lvl = levelFor(p.xp || 0), nextXp = lvl * lvl * 10
      const hrs = (m: number) => (m >= 60 ? Math.round(m / 6) / 10 + 'h' : (m || 0) + 'm')
      const name = p.display_name
      const text =
        cmd === 'level' ? `${name} is level ${lvl} (${(p.xp || 0).toLocaleString()} XP, ${Math.max(0, nextXp - (p.xp || 0)).toLocaleString()} to level ${lvl + 1})`
        : cmd === 'streak' ? `${name}: ${p.active_streak || 0} day streak (best ${p.best_streak || 0})`
        : cmd === 'time' ? `${name} hung out: gaming ${hrs(p.mins_gaming)}, chill ${hrs(p.mins_chill)}, study ${hrs(p.mins_study)}, workout ${hrs(p.mins_workout)}`
        : cmd === 'whois' ? `${name} (@${p.handle})${p.pronouns ? ' · ' + p.pronouns : ''}\nLevel ${lvl} · ${(p.points || 0).toLocaleString()} aura${p.about ? '\n' + p.about.slice(0, 120) : ''}\nOn ZeeT since ${new Date(p.created_at).toLocaleDateString()}`
        : `${name}\nLevel ${lvl} · ${(p.xp || 0).toLocaleString()} XP\n${(p.points || 0).toLocaleString()} aura (ZeeT coins)\nStreak ${p.active_streak || 0} days (best ${p.best_streak || 0})\n${(p.msgs_sent || 0).toLocaleString()} messages sent`
      await pub({ title: cmd === 'whois' ? 'Who is' : cmd === 'time' ? 'Hangout time' : cmd === 'level' ? 'Level' : cmd === 'streak' ? 'Streak' : 'Stats', text, icon: 'bar-chart' })
      return true
    }
    case 'top': {
      const s = app.get()
      const ids = [s.userId, ...s.friends.filter((f) => f.status === 'accepted').map((f) => f.profile.id)]
      const { data } = await sb.from('zt_profiles').select('display_name, points').in('id', ids).order('points', { ascending: false }).limit(10)
      const rows = (data || []) as { display_name: string; points: number }[]
      await pub({ title: 'Gang leaderboard', text: rows.map((r, i) => `${i + 1}. ${r.display_name}: ${(r.points || 0).toLocaleString()} aura`).join('\n') || 'Add your gang first', icon: 'trophy' })
      return true
    }
    case 'gang': {
      const s = app.get()
      const g = s.friends.filter((f) => f.status === 'accepted')
      const online = s.online
      const on = g.filter((f) => online[f.profile.id]).map((f) => f.profile.display_name)
      say({ title: 'Your gang', text: `${g.length} in your gang, ${on.length} online${on.length ? ': ' + on.join(', ') : ''}`, icon: 'users' })
      return true
    }
    // ------------------------------------------------ fun
    case 'compliment':
      await pub({ title: 'Compliment', text: `${who} ${pick(COMPLIMENTS)}`, icon: 'heart' })
      xp()
      return true
    case 'roast':
      await pub({ title: 'Roast (with love)', text: `${who} ${pick(ROASTS)}`, icon: 'flame' })
      return true
    case 'hype':
      await pub({ title: 'Hype', text: `${who} ${pick(HYPES)}`, icon: 'zap' })
      return true
    case 'joke':
      await pub({ title: 'Joke', text: pick(JOKES), icon: 'laugh' })
      return true
    case 'fact':
      await pub({ title: 'Fun fact', text: pick(FACTS), icon: 'lightbulb' })
      return true
    case 'fortune':
      await pub({ title: 'Fortune', text: `${myName}: ${FORTUNES[daySeed(myName, FORTUNES.length)]}`, icon: 'sparkles' })
      return true
    case 'quote':
      await pub({ title: 'Quote', text: pick(QUOTES), icon: 'quote' })
      return true
    case 'vibe':
      await pub({ title: 'Vibe check', text: `${who}'s vibe today: ${VIBES[daySeed(who, VIBES.length)]}`, icon: 'sparkles' })
      return true
    case 'iq':
      await pub({ title: 'IQ test', text: `${who} has an IQ of ${60 + daySeed(who + 'iq', 141)} (very scientific)`, icon: 'brain' })
      return true
    case 'aurafarm':
      await pub({ title: 'Aura farming', text: `${myName} farmed +${rnd(1, 9999).toLocaleString()} aura (not real, but the vibes are)`, icon: 'coins' })
      return true
    case 'calc': {
      const v = calc(rest)
      if (v === null) { say({ title: 'Calc', text: 'Try /calc (12 + 8) * 3', icon: 'calculator' }); return true }
      await pub({ title: 'Calc', text: `${rest.trim()} = ${Math.round(v * 1e8) / 1e8}`, icon: 'calculator' })
      return true
    }
    case 'countdown': {
      const n = Math.min(10, Math.max(1, parseInt(rest) || 3))
      for (let i = n; i > 0; i--) {
        await pub({ title: 'Countdown', text: String(i), icon: 'timer' })
        await new Promise((r) => setTimeout(r, 1000))
      }
      await pub({ title: 'Countdown', text: 'GO!', icon: 'rocket' })
      return true
    }
    // ------------------------------------------------ stickers and GIFs
    case 'sticker': {
      const s = findSticker(rest)
      if (!s) { say({ title: 'Stickers', text: 'No sticker called that. Try /stickers', icon: 'sticker' }); return true }
      if (!ctx.send) { say({ title: 'Stickers', text: "Stickers don't work here yet", icon: 'sticker' }); return true }
      await ctx.send('sticker', s.data)
      return true
    }
    case 'stickers': {
      const names = (p: string) => ALL_STICKERS.filter((s) => s.data.startsWith('zeet:' + p)).map((s) => s.data.split('/')[1]).join(', ')
      say({ title: 'ZeeT stickers', text: `Send one with /sticker name\nZeeT Bot: ${names('bot')}\nVibes: ${names('vibe')}\nWords: ${names('word')}`, icon: 'sticker' })
      return true
    }
    case 'gif': {
      if (!rest) { say({ title: 'GIF', text: 'Try /gif happy dance', icon: 'image' }); return true }
      if (!ctx.send) { say({ title: 'GIF', text: "GIFs don't work here yet", icon: 'image' }); return true }
      const r = await searchGifs(rest)
      if (r.error || !r.gifs.length) { say({ title: 'GIF', text: r.error || 'No GIFs for that', icon: 'image' }); return true }
      await ctx.send('gif', pick(r.gifs.slice(0, 8)).url)
      return true
    }
  }
  return false
}

/** commands that just turn into text */
export function moreText(cmd: string, rest: string): string | null {
  switch (cmd) {
    case 'mock': return rest ? rest.split('').map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('') : null
    case 'clap': return rest ? rest.trim().split(/\s+/).join(' 👏 ') + ' 👏' : null
    case 'reverse': return rest ? [...rest].reverse().join('') : null
    case 'lenny': return (rest ? rest + ' ' : '') + '( ͡° ͜ʖ ͡°)'
    case 'tableflip': return (rest ? rest + ' ' : '') + '(╯°□°)╯︵ ┻━┻'
    case 'unflip': return (rest ? rest + ' ' : '') + '┬─┬ノ( º _ ºノ)'
  }
  return null
}
