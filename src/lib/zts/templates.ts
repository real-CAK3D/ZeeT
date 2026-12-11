// Ready-made ZeeTScript packs. Import one from the Studio's Templates tab or with /zts import <name>.
// Script packs add commands/buttons/events; Look packs add a lib/look.zts you pull into any script with {use:look}.
import type { ZtsFile } from './engine'

export type Template = { id: string; name: string; kind: 'script' | 'look'; icon: string; about: string; teaches: string[]; files: ZtsFile[] }
const f = (path: string, body: string): ZtsFile => ({ path, body: body.replace(/^\n/, '') })

export const TEMPLATES: Template[] = [
  {
    id: 'starter', name: 'Starter pack', kind: 'script', icon: 'sparkles',
    about: 'Your first commands: /hello, /hug @someone and /dicebattle. Read them, change them, make them yours.',
    teaches: ['{me}', 'person options', '{random}', '{num}', '{if}', '{use}'],
    files: [
      f('commands/hello.zts', `
---
about: Say hi to your bot
icon: hand
---
{random:Yo {me}! What's good?|Heyyy {me} 👋|{me} just pulled up. Everyone act natural}
{use:sign}`),
      f('commands/hug.zts', `
---
about: Give someone a hug
icon: heart
options:
  - who: person, required, who gets the hug
---
{me} gives {who} a {random:big|tiny|super squishy|legendary} hug!
{use:sign}`),
      f('commands/dicebattle.zts', `
---
about: Roll against the bot
icon: dices
cooldown: 10s
---
{=(mine):{num:1-20}}{=(bots):{num:1-20}}
{cardtitle:Dice battle}
{field(You):{mine}}{field({bot}):{bots}}
{if({mine}>{bots}):{me} wins! 🏆|{if({mine}={bots}):A tie?! Run it back|{bot} wins this one 😎}}`),
      f('lib/sign.zts', `{footer:— {bot}}`)
    ]
  },
  {
    id: 'welcome', name: 'Welcome crew', kind: 'script', icon: 'party-popper',
    about: 'Greets people the first time they join your room, with a button to wave back, plus /rules.',
    teaches: ['events/join.zts', '{button}', 'buttons/', '{data}'],
    files: [
      f('events/join.zts', `
---
theme: candy
icon: party-popper
---
{cardtitle:Welcome to {room}!}
{random:Everyone say hi to {me}!|{me} has entered the chat ✨|A wild {me} appeared!}
You're person number {count+:joined}{count:joined} to join. Check /rules!
{button(Wave 👋|green|{me}):wave}`),
      f('buttons/wave.zts', `{me} waves at {data}! 👋`),
      f('commands/rules.zts', `
---
about: The room rules
icon: list
reply: only me
---
{cardtitle:{room} rules}
{field(1):Be kind. No mean stuff}
{field(2):Keep it clean}
{field(3):No spam}
{field(4):Have fun!}`)
    ]
  },
  {
    id: 'economy', name: 'Coins economy', kind: 'script', icon: 'coins',
    about: 'A play-money economy just for your bot: /daily, /work, /coins, /pay, /rich and a /store with a pick menu.',
    teaches: ['me.keys', '{count+}', 'cooldowns', '{top}', '{rank}', '{menu}', '{picked}'],
    files: [
      f('commands/daily.zts', `
---
about: Grab your daily coins
icon: gift
cooldown: 20h
---
{=(got):{num:50-150}}{count+({got}):me.coins}
{cardtitle:Daily coins}
{me} got {got} coins! You have {commas:{count:me.coins}} now.`),
      f('commands/work.zts', `
---
about: Do a job for coins
icon: briefcase
cooldown: 1h
---
{=(job):{random:walked a dog|fixed a bug|sold lemonade|tutored a robot|cleaned a dragon cave}}
{=(pay):{num:10-60}}{count+({pay}):me.coins}
{me} {job} and earned {pay} coins 💰`),
      f('commands/coins.zts', `
---
about: See your coins
icon: wallet
options:
  - who: person, whose coins
---
{if({who}=):{me} has {commas:{count:me.coins}} coins ({rank:coins})|{who} has {commas:{count:target.coins}} coins}`),
      f('commands/pay.zts', `
---
about: Give someone coins
icon: hand-coins
options:
  - who: person, required
  - amount: number, required
---
{if({amount}<1):{stop:Pay at least 1 coin}|}
{if({amount}>{count:me.coins}):{stop:You only have {count:me.coins} coins}|}
{if({who.handle}={me.handle}):{stop:Nice try 😂}|}
{count-({amount}):me.coins}{count+({amount}):target.coins}
{me} paid {who} {commas:{amount}} coins 💸`),
      f('commands/rich.zts', `
---
about: Coin leaderboard
icon: trophy
---
{cardtitle:Richest in town}
{top(coins):5}`),
      f('commands/store.zts', `
---
about: Spend coins on silly stuff
icon: store
---
{cardtitle:The store}
Pick something. Prices: Cookie 20, Crown 200, Rocket 500
{menu(What do you want?|buy):Cookie|Crown|Rocket}`),
      f('buttons/buy.zts', `
{=(price):{switch({picked}):Cookie=20|Crown=200|Rocket=500|0}}
{if({price}>{count:me.coins}):{stop:{me} needs {price} coins for a {picked}}|}
{count-({price}):me.coins}{count+:me.{lower:{picked}}}
{me} bought a {picked}! They have {count:me.{lower:{picked}}} now.`)
    ]
  },
  {
    id: 'giveaway', name: 'Giveaway', kind: 'script', icon: 'gift',
    about: 'Admins start a giveaway, people tap Enter, admins draw a winner.',
    teaches: ['who: admins', 'saved lists', '{in}', '{random:{load:…}}'],
    files: [
      f('commands/giveaway.zts', `
---
about: Start a giveaway
icon: gift
who: admins
options:
  - prize: text, required
---
{save(room.prize):{prize}}{forget:room.entries}
{cardtitle:🎉 Giveaway!}
Up for grabs: {prize}
Tap Enter to join. An admin types /draw to pick a winner.
{button(Enter|green):enter}`),
      f('buttons/enter.zts', `
{if({in({me}):{load:room.entries}}=true):{only-me}{stop:You're already in!}|}
{push(room.entries):{me}}
{me} entered! ({items:{load:room.entries}} in so far)`),
      f('commands/draw.zts', `
---
about: Pick the giveaway winner
icon: crown
who: admins
---
{if({load:room.entries}=):{stop:Nobody entered yet}|}
{cardtitle:🏆 Winner!}
{random:{load:room.entries}} won {load:room.prize}! GG
{forget:room.entries}`)
    ]
  },
  {
    id: 'games', name: 'Mini games', kind: 'script', icon: 'gamepad',
    about: 'Rock paper scissors, a number guess game and a heads-or-tails call with buttons.',
    teaches: ['choice options', '{switch}', 'room.keys', 'button {data}'],
    files: [
      f('commands/shoot.zts', `
---
about: Rock paper scissors vs the bot
icon: hand
options:
  - move: choice(rock, paper, scissors), required
---
{=(bot):{random:rock|paper|scissors}}
{=(r):{move}-{bot}}
{cardtitle:{upper:{move}} vs {upper:{bot}}}
{if({move}={bot}):Tie!|{any({r}=rock-scissors|{r}=paper-rock|{r}=scissors-paper):{me} wins 🎉{count+:me.rpswins}|{bot} wins 😈}}`),
      f('commands/number.zts', `
---
about: Guess the secret number (1-100)
icon: hash
options:
  - guess: number
---
{if({load:room.secret}=):{save(room.secret):{num:1-100}}{save(room.tries):0}|}
{if({guess}=):{stop:I'm thinking of a number from 1 to 100. Guess with /number 50}|}
{count+:room.tries}
{if({guess}={load:room.secret}):🎯 {me} got it! It was {load:room.secret} after {count:room.tries} tries{forget:room.secret}|{if({guess}<{load:room.secret}):Higher! ⬆️|Lower! ⬇️}}`),
      f('commands/toss.zts', `
---
about: Call heads or tails
icon: coins
---
{cardtitle:Call it!}
{me}, heads or tails?
{button(Heads|purple|heads):call}{button(Tails|blue|tails):call}`),
      f('buttons/call.zts', `
{=(flip):{coin}}
It's {flip}! {if({flip}={data}):{me} called it 🎉|{me} missed 😅}`)
    ]
  },
  {
    id: 'clicker', name: 'Cookie clicker', kind: 'script', icon: 'cookie',
    about: 'A shared cookie counter for the whole room. Everyone taps, the number goes up.',
    teaches: ['room counters', 'buttons that post again', '{chance}'],
    files: [
      f('commands/cookie.zts', `
---
about: The room cookie jar
icon: cookie
---
{cardtitle:🍪 Cookie jar}
{room} has baked {commas:{count:room.cookies}} cookies.
{button(Bake!|green):bake}`),
      f('buttons/bake.zts', `
{=(n):{chance(10):10|1}}{count+({n}):room.cookies}{count+({n}):me.baked}
{if({n}=10):✨ GOLDEN COOKIE! {me} baked 10!|{me} baked a cookie.} Total: {commas:{count:room.cookies}}
{button(Bake!|green):bake}`)
    ]
  },
  {
    id: 'ideas', name: 'Idea box', kind: 'script', icon: 'lightbulb',
    about: 'People send ideas with /idea or a form button; /ideas shows the newest five.',
    teaches: ['{ask} forms', '{input}', 'numbered keys', '{repeat}'],
    files: [
      f('commands/idea.zts', `
---
about: Send an idea to the room
icon: lightbulb
options:
  - text: text
---
{if({text}=):{cardtitle:Idea box}Got an idea? Tap the button.{ask(What's your idea?|Send):idea-form}{stop}|}
{=(input):{text}}{use:save-idea}`),
      f('buttons/idea-form.zts', `{use:save-idea}`),
      f('lib/save-idea.zts', `
{count+:room.ideas}
{save(room.idea{count:room.ideas}):{input} (by {me})}
{cardtitle:Idea #{count:room.ideas}}
{input}
{footer:from {me}}`),
      f('commands/ideas.zts', `
---
about: The newest ideas
icon: list
---
{cardtitle:Newest ideas}
{if({count:room.ideas}=0):{stop:No ideas yet. Send one with /idea}|}
{repeat({math:min(5,{count:room.ideas})}):#{math:{count:room.ideas}-{i}+1} {load:room.idea{math:{count:room.ideas}-{i}+1}}
}`)
    ]
  },
  {
    id: 'replies', name: 'Auto replies', kind: 'script', icon: 'message-circle',
    about: 'Your bot answers when someone says gm, gn or ily in chat (no / needed).',
    teaches: ['events/message.zts', 'triggers', '{message}', '{contains}'],
    files: [
      f('events/message.zts', `
---
triggers: gm, good morning, gn, good night, ily
match: word
---
{if({contains(gn):{message}}=true):{random:Night night {me} 🌙|Sleep tight {me}!}|{if({contains(night):{message}}=true):Sweet dreams {me} 💤|{if({contains(ily):{message}}=true):ily too {me} 💜|{random:GM {me} ☀️|Good morning sunshine!|Rise and grind {me}}}}}`)
    ]
  },
  {
    id: 'pet', name: 'Room pet', kind: 'script', icon: 'cat',
    about: 'A pet the whole room looks after. Feed it and play with it before it gets grumpy.',
    teaches: ['{unix}', '{ago}', '{math}', 'several buttons'],
    files: [
      f('commands/pet.zts', `
---
about: Check on the room pet
icon: cat
---
{default(name):{load:room.petname}}{if({name}=):{save(room.petname):Biscuit}{=(name):Biscuit}|}
{cardtitle:{name}}
{=(full):{math:max(0, 10 - round(({unix}-{if({load:room.fed}=):{unix}|{load:room.fed}})/3600))}}
{field(Hunger):{repeat({full}):🍖}{if({full}=0):starving!|}}
{field(Happy):{count:room.happy} ❤️}
{field(Last fed):{if({load:room.fed}=):never|{ago:{load:room.fed}} ago}}
{button(Feed|green):feed}{button(Play|blue):play}`),
      f('buttons/feed.zts', `{save(room.fed):{unix}}{me} fed {load:room.petname}! Nom nom 🍖`),
      f('buttons/play.zts', `{count+:room.happy}{me} played with {load:room.petname}! {random:🎾|🧶|🦴}`)
    ]
  },
  {
    id: 'notes', name: 'Room notes', kind: 'script', icon: 'sticky-note',
    about: 'Like Carl-bot tags: save short notes and call them back. /note set wifi the password is on the fridge, then /note wifi.',
    teaches: ['sub-commands with choice', 'keys built from options', '{forget}'],
    files: [
      f('commands/note.zts', `
---
about: Save and show room notes
icon: sticky-note
options:
  - name: word, required
  - text: text
aliases: notes
---
{switch({name}):set={use:note-set}|delete={use:note-delete}|{if({load:room.n-{lower:{name}}}=):No note called "{name}". Make one: /note set {name} your text|{cardtitle:📝 {name}}{load:room.n-{lower:{name}}}}}`),
      f('lib/note-set.zts', `
{=(say):{3+}}
{if({2}=):{stop:Try /note set name your text}|}
{save(room.n-{2}):{say}}Saved note "{2}". Show it with /note {2}`),
      f('lib/note-delete.zts', `{forget:room.n-{2}}Deleted note "{2}"`)
    ]
  },
  // ---------- look packs (card styles) ----------
  { id: 'look-neon', name: 'Neon look', kind: 'look', icon: 'zap', about: 'Glowing neon card. Add {use:look} to any script.', teaches: ['{theme}', '{color}', '{use}'], files: [f('lib/look.zts', `{theme:neon}{color:pink}`)] },
  { id: 'look-galaxy', name: 'Galaxy look', kind: 'look', icon: 'sparkles', about: 'Deep space card with stars.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:galaxy}{color:indigo}`)] },
  { id: 'look-candy', name: 'Candy look', kind: 'look', icon: 'candy', about: 'Soft pastel candy stripes.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:candy}{color:pink}`)] },
  { id: 'look-terminal', name: 'Hacker look', kind: 'look', icon: 'terminal', about: 'Green-on-black terminal text.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:terminal}{color:green}{footer:> ran by {bot}}`)] },
  { id: 'look-retro', name: 'Retro look', kind: 'look', icon: 'gamepad', about: 'Chunky 8-bit arcade card.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:retro}{color:orange}`)] },
  { id: 'look-gold', name: 'Gold look', kind: 'look', icon: 'crown', about: 'Fancy gold trim for big wins.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:gold}{color:gold}`)] },
  { id: 'look-ocean', name: 'Ocean look', kind: 'look', icon: 'waves', about: 'Cool blue waves.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:ocean}{color:teal}`)] },
  { id: 'look-lava', name: 'Lava look', kind: 'look', icon: 'flame', about: 'Hot red and orange.', teaches: ['{theme}'], files: [f('lib/look.zts', `{theme:lava}{color:red}`)] }
]

export const findTemplate = (id: string) => TEMPLATES.find((t) => t.id === id.toLowerCase().replace(/^look:/, 'look-'))
