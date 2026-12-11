// The ZeeTScript docs, shown in the app (Settings → Help & more → ZTS Docs, the Studio's Docs button, /zts docs).
// A tiny markdown: "## " headings, "- " lists, "> " tips, "| a | b |" tables, ``` code ``` (```zts blocks get a Try it button),
// `code` and **bold** inline. {{BLOCKS}} is replaced by the full block reference.
export type DocPage = { id: string; title: string; group: string; body: string; keywords?: string }

export const DOCS: DocPage[] = [
  // ------------------------------------------------------------ Getting started
  {
    id: 'welcome', group: 'Getting started', title: 'Welcome to ZeeTScript',
    body: `
ZeeTScript (**ZTS**) is how you teach your ZeeT bot new tricks. You write little scripts, and your bot turns them into slash commands, buttons, pick menus, forms, polls, welcome messages and auto replies in your rooms.

If you've used Carl-bot tags on Discord, you already know most of it: text with \`{blocks}\` in it. If you haven't, no stress. It's way easier than real coding.

\`\`\`zts
Hey {me}! You rolled a {num:1-6} 🎲
\`\`\`

Tap **Try it** on any example in these docs to see what it does.

## What you can build
- Commands with options: \`/hug @maya\`, \`/pay @leo 50\`, \`/rps rock\`
- Cards with a title, icon, color, a theme skin and labelled fields
- Buttons, pick menus and little forms people fill in
- Memory: coins, counters, leaderboards, saved notes, a room pet
- Cooldowns and rules (only mods, only the room owner…)
- Welcome cards when someone joins, and replies when someone says "gm"
- Polls, floating reactions and private notes to someone's inbox

## How it works
1. You write scripts in the **Studio** (your bot's files).
2. You **test** them right there. Tests use pretend memory, so nothing breaks.
3. You **submit**. A ZeeT creator reads your scripts to keep ZeeT safe and kind.
4. Once it's approved it goes **live**, and your commands work in rooms where your bot is.

> Your bot's scripts run on ZeeT's server, not on anyone's phone. That's why every bot card shows a **real** tag: nobody can fake what a bot said.

## Where to next
- New here? Do the **Quick start** (5 minutes).
- Want ready-made stuff? Check **Templates & looks**.
- Know Carl-bot? Read **Coming from Carl-bot**.
`
  },
  {
    id: 'quickstart', group: 'Getting started', title: 'Quick start (5 minutes)',
    body: `
Let's make \`/highfive\`.

## 1. Open the Studio
Type \`/zts studio\` in any chat, or open your bot (\`/bot\`) and tap **Open Studio**.

## 2. Make a command
Tap the **+** next to **commands/** and name it \`highfive\`. You get a file called \`commands/highfive.zts\`. Replace what's in it with this:

\`\`\`zts
---
about: High five someone
icon: hand
options:
  - who: person, required
---
{me} high-fived {who}! ✋ {random:Nice!|Legendary.|That was LOUD}
\`\`\`

The part between the \`---\` lines is the **header**. It says what the command is for and what people can type after it. Everything under it is the **script**.

## 3. Test it
Type \`@testpal\` in the Test box and tap **Run**. You'll see the card your bot would post. Try it without a name too: the bot tells you how to use it.

## 4. Save and submit
Tap **Save**, then **Submit for a check**. You'll get an inbox message when a creator approves it (or asks for changes).

## 5. Use it
Your bot works in:
- **Your own rooms**, once you switch on "My bot runs my rooms" in your bot's settings
- **Other people's rooms**, if your bot is **verified** and the room's admins let it in (Bots tab in the room)

Then type \`/highfive @someone\`. Done! 🎉

> Stuck? Every error in the Studio says what's wrong. **FAQ & fixes** explains the common ones.
`
  },
  {
    id: 'studio', group: 'Getting started', title: 'The Studio',
    body: `
The Studio is your bot's code editor. Open it with \`/zts studio\` or the **Open Studio** button on your bot.

## Files
Your bot has four folders:
| Folder | What goes there |
| commands/ | One file per slash command. \`commands/daily.zts\` = \`/daily\` |
| buttons/ | What happens when someone taps a button, picks from a menu or sends a form |
| events/ | \`join.zts\` runs when someone joins a room for the first time. \`message.zts\` runs when a chat message has a trigger word |
| lib/ | Bits you reuse. Pull one into any script with \`{use:name}\` |

Names are small letters, numbers, \`-\` and \`_\` (24 max). Each file is up to 4,000 bytes.

## The editor
- Type \`{\` and the Studio suggests blocks. Tap one to drop it in.
- The chips under the editor insert common blocks.
- The check bar says **Looks good** or tells you what's broken, as you type.
- **Ctrl+S** saves. **Tab** adds two spaces.
- Files marked **new** or **changed** are different from your live version.

## Testing
The Test bar runs the file you're on:
- Type what people would type after the command (try \`@testpal\` or \`@testbuddy\` for person options).
- Pick who's running it: room owner, admin, mod or member. Handy for testing \`{require}\`.
- Tap buttons on the preview card to run your \`buttons/\` files.
- Tests use **pretend memory**. **Reset** wipes it. Your real bot's memory is never touched.

## Submitting
You need your own bot first: buy its **Bot Room key** in the Swag shop (it goes on sale after your first full day on ZeeT). Until then ZeeT Bot runs your commands.

**Submit for a check** sends a copy of all your files to the creators. While you wait, your last approved version keeps working. Your status shows at the top:
| Status | Meaning |
| Draft | Never sent, or changed since |
| Waiting for a check | A creator will look soon |
| Live | Approved and running |
| Needs changes | Read the note, fix it, send again |

**Turn off** stops your bot's scripts everywhere. Submit again to turn them back on.

## Review rooms
While your bot is **Waiting for a check**, tap **Review room** in the Studio (or a creator opens one for you and you get an inbox message). It's a private hangout just for this check: only you and the creators can get in, and nobody can invite anyone else.
- In there, the bot runs the version you sent, not your live one. Type its commands in the call chat to show them off, and explain what they do.
- The creator can run every command and tap every button too. Test runs there use pretend memory, so coins and counters on your real bot don't change.
- The **Code** tab (or the Bot check chip in the call) shows every file, with **Copy** on each one and **Copy all**. Paste fixes into your Studio and submit again.
- The creator can approve or ask for changes right from the Code tab. After that the room stays as a record, but the bot stops running in it.

## Memory tab
See everything your live bot remembers, forget single things, or wipe it all.
`
  },
  {
    id: 'rooms', group: 'Getting started', title: 'Bots in rooms',
    body: `
ZTS commands run in **rooms** (calls and room chats).

## Your own rooms
Open your bot and switch on **My bot runs my rooms**. Your bot then answers in every room you own, and its commands show up in the \`/\` menu there.

## Other people's rooms
1. Get your bot **verified**: open your bot, tap **Ask to be verified**. A creator checks it.
2. In a room you're in, open **Bots** and tap **Bring <your bot> in**.
3. The room's admins say yes or no. Up to 5 guest bots per room.

If you leave the room or get banned, your bot leaves too. Renaming your bot drops its verified badge until it's checked again.

## Who answers what
- ZeeT's own commands (\`/roll\`, \`/trivia\`…) always win. You can't take their names.
- If two bots have the same command, the room owner's bot wins.
- Everyone in the room can use your commands and tap your buttons, unless your script says otherwise (see **Cooldowns & permissions**).
`
  },
  // ------------------------------------------------------------ Basics
  {
    id: 'blocks', group: 'Basics', title: 'Blocks 101', keywords: 'syntax payload parameter nesting escape pipe',
    body: `
A script is plain text plus **blocks**. A block is a name in curly brackets. When the script runs, every block is swapped for its answer.

## The three shapes
\`\`\`
{name}                 just the name
{name:payload}         with a payload after a colon
{name(param):payload}  with a parameter in brackets too
\`\`\`

\`\`\`zts
{me}  {upper:loud}  {replace(cats,dogs):I love cats}
\`\`\`

## Blocks inside blocks
Blocks can go inside other blocks. The inner ones run first.

\`\`\`zts
{upper:{me} rolled {num:1-100}}
\`\`\`

## The | sign
Many blocks take a list split by \`|\`: \`{random:a|b|c}\`, \`{if(x=1):yes|no}\`. Only a \`|\` you type splits a list. A \`|\` that comes out of another block doesn't. Need a real \`|\` in your text? Use \`{pipe}\`.

## Typing { and }
Put a backslash in front: \`\\{me}\` shows \`{me}\`. Or use \`{lb}\` and \`{rb}\`.

## Mistakes
If a block name doesn't exist, it shows up exactly as you typed it, so it's easy to spot. The Studio also warns you before you save.

\`\`\`zts
{me} says {wobble}
\`\`\`

## Comments
\`{//:a note}\` is ignored. Use it to explain your code to future you.
`
  },
  {
    id: 'headers', group: 'Basics', title: 'Command files & headers', keywords: 'about icon cooldown who reply theme aliases',
    body: `
Every file in \`commands/\` is one command, named after the file. The top of the file can have a **header** between two \`---\` lines:

\`\`\`
---
about: Give someone a cookie
icon: cookie
options:
  - who: person, required, who gets it
  - flavor: choice(choc, sugar, oat)
cooldown: 30s
who: everyone
reply: everyone
theme: candy
aliases: biscuit, snack
---
{me} gave {who} a {flavor} cookie!
\`\`\`

## Header settings
| Setting | What it does |
| about | Shows in the / menu (100 letters) |
| icon | The card's icon (see **The card** for names) |
| options | What people type after the command (see **Options**) |
| cooldown | How often each person can use it: \`10s\`, \`5m\`, \`2h\`, \`1d\` (7 days max) |
| who | Who can use it: everyone, members, mods, admins, roomowner, owner (that's you) |
| reply | \`everyone\` (default) or \`only me\`: only the person who used it sees the card |
| theme | A card skin: default, neon, candy, galaxy, retro, terminal, gold, ocean, forest, sunset, ice, lava |
| aliases | Up to 5 other names for the same command |

Event files use two extra settings: \`triggers\` and \`match\` (see **Auto replies**).

> The header is optional. A file with just \`Hi {me}!\` works fine.
`
  },
  {
    id: 'options', group: 'Basics', title: 'Options (what people type)', keywords: 'arguments args person number choice yesno required usage target mention',
    body: `
Options are like Discord slash command options. List them in the header, one per line:

\`\`\`
options:
  - who: person, required
  - amount: number
  - note: text
\`\`\`

Each line is \`- name: type\`, then optional extras split by commas: \`required\`, and a short hint about what it is.

## Types
| Type | People type | You get |
| text | anything | the rest of the message. Must be the last option |
| word | one word (or "a few words" in quotes) | that word |
| number | 5, 2.5, -3 | the number. Anything else gets an error |
| person | @handle or a name in the room | their name. Also {who.handle} and {who.mention} |
| choice(a, b, c) | one of the choices | the choice. Up to 25 |
| yesno | yes, no, y, n, on, off | yes or no |

Use an option by its name: \`{who}\`, \`{amount}\`. If it wasn't given, it's empty.

## Required options
If a \`required\` option is missing, ZeeT tells the person how to use the command (only they see it), like \`Missing "who". Usage: /hug <who> [style]\`. Your script doesn't even run.

## {target}
\`{target}\` is the first **person** option. With no person option, it's whoever they @mentioned anywhere. If nobody, it's the person using the command. \`target.\` memory keys use the same person.

## Raw words
\`{args}\` is everything after the command. \`{1}\`, \`{2}\`… are single words, \`{2+}\` is word 2 to the end, and \`{argcount}\` is how many words.

\`\`\`zts
You typed {argcount} words. The first was "{1}".
\`\`\`
`
  },
  {
    id: 'variables', group: 'Basics', title: 'Variables',
    body: `
Variables hold a value while the script runs. Set one with \`{=(name):value}\`, then use \`{name}\`.

\`\`\`zts
{=(roll):{num:1-20}}You rolled {roll}. {if({roll}>=15):Crit! 💥|Meh.}
\`\`\`

Without a variable, \`{num:1-20}\` would roll a new number every time you used it.

- \`{=(x):…}\` also works as \`{set(x):…}\` or \`{let(x):…}\`.
- \`{default(x):value}\` sets \`x\` only if it's empty.
- \`{get:x}\` is the same as \`{x}\`.
- Option names are variables too.
- Variables are gone when the script ends. To keep something, use **Memory**.
`
  },
  // ------------------------------------------------------------ Decisions
  {
    id: 'logic', group: 'Making decisions', title: 'Conditions & logic', keywords: 'if else any all switch not stop compare operators',
    body: `
## {if}
\`{if(check):then|else}\`. Only the side that matches runs.

\`\`\`zts
{=(n):{num:1-10}}{n} is {if({n}>5):big|small}
\`\`\`

## Checks
| Check | True when |
| a=b | same (numbers as numbers, words ignoring capitals) |
| a!=b | different |
| a>b  a<b  a>=b  a<=b | bigger / smaller |
| a has b | a contains b |
| a in x,y,z | a is one of x, y, z |
| a startswith b | a starts with b (also endswith) |
| just a value | it isn't empty, false, no, 0 or off |

\`\`\`zts
{if({me} has a):Your name has an A|No A in your name}
\`\`\`

## {any} and {all}
\`\`\`zts
{=(d):{day}}{any({d}=Saturday|{d}=Sunday):Weekend vibes 🎉|School day 📚}
\`\`\`

## {switch}
Pick by label. The last one without a label is the "anything else".

\`\`\`zts
{=(m):{random:rock|paper|scissors}}{m}: {switch({m}):rock=🪨|paper=📄|scissors=✂️|?}
\`\`\`

## {stop}
Ends the script right there. Text written before it stays. \`{stop:message}\` replaces the reply with the message.

\`\`\`zts
{if({num:1-2}=1):{stop:Nope, not today}|}You got through!
\`\`\`

\`{break}\` is the same as \`{stop}\`. \`{not:value}\` flips true and false.
`
  },
  {
    id: 'random', group: 'Making decisions', title: 'Randomness', keywords: 'random weights num range chance dice coin shuffle someone',
    body: `
\`\`\`zts
{random:pizza|tacos|sushi} · {num:1-100} · {coin} · {dice:2d6} · {chance(10):RARE|common}
\`\`\`

| Block | Gives |
| {random:a|b|c} | one item. Only that item runs |
| {random:5*common|1*rare} | weighted: common shows 5 times as often |
| {num:1-100} | a whole number between the two |
| {chance(25):yes|no} | yes 25% of the time |
| {coin} | heads or tails |
| {dice:3d6+2} | rolls three 6-sided dice and adds 2 |
| {shuffle:a|b|c} | the list in a random order |
| {someone} | a random person in the room (not you) |

\`\`\`zts
{random:3*🍎 apple|2*🍌 banana|1*🌟 golden star}
\`\`\`

> \`{random:{load:room.list}}\` picks from a saved list. See **Lists**.
`
  },
  // ------------------------------------------------------------ Text etc
  {
    id: 'text', group: 'Text, numbers & time', title: 'Text & maths', keywords: 'upper lower title replace len reverse substr repeat mock spoiler math commas ordinal calc',
    body: `
## Text
\`\`\`zts
{upper:shout} · {lower:WHISPER} · {title:the big boss} · {reverse:stressed} · {len:hello} · {mock:no way bro}
\`\`\`

| Block | Does |
| {replace(old,new):text} | swaps every old for new |
| {contains(word):text} | true if the word is in the text |
| {startswith(x):text}, {endswith(x):text} | true or false |
| {substr(2,4):hello} | letters 2 to 4: ell |
| {trim: text } | no spaces at the ends |
| {repeat(3):hi } | says it 3 times (25 max). {i} is the count |
| {spoiler:text} | hidden until tapped |

\`\`\`zts
{repeat(5):{i}… }liftoff! 🚀
\`\`\`

## Maths
\`{math:…}\` does \`+ - * / % ^\`, brackets, and \`round() floor() ceil() abs() min() max() sqrt()\`.

\`\`\`zts
{=(a):{num:1-12}}{=(b):{num:1-12}}{a} × {b} = {math:{a}*{b}}
\`\`\`

\`{commas:1234567}\` gives 1,234,567. \`{ordinal:22}\` gives 22nd.
`
  },
  {
    id: 'lists', group: 'Text, numbers & time', title: 'Lists',
    body: `
A list is items split by \`|\`.

\`\`\`zts
{list(2):red|green|blue} · {items:a|b|c} · {in(b):a|b|c} · {join( + ):a|b|c} · {sort:pear|apple|fig}
\`\`\`

| Block | Gives |
| {list(2):…} | item 2. Also list(last) and list(random) |
| {items:…} | how many items |
| {in(x):…} | true if x is in the list |
| {join(sep):…} | the items with sep between them |
| {sort:…} | A to Z, with commas |

## Saved lists
Keep a list in memory with \`{push}\` and \`{pull}\`, then use it with any list block:

\`\`\`zts
{push(room.snacks):chips}{push(room.snacks):cookies}{push(room.snacks):grapes}We have {items:{load:room.snacks}} snacks. Tonight: {random:{load:room.snacks}}
\`\`\`
`
  },
  {
    id: 'time', group: 'Text, numbers & time', title: 'Time',
    body: `
\`\`\`zts
It's {time} on {day}, {date}.
\`\`\`

Times show in the clock of the person using the command.

| Block | Gives |
| {time} | 4:05 PM |
| {date} | Dec 10, 2026 |
| {day} | Thursday |
| {unix} | seconds since 1970. Save it to remember when something happened |
| {ago:seconds} | how long ago that was: 5m, 3h, 2d |

\`\`\`zts
{save(me.seen):{unix}}Saved! Last seen {ago:{load:me.seen}} ago.
\`\`\`
`
  },
  // ------------------------------------------------------------ Memory
  {
    id: 'memory', group: 'Memory', title: 'Memory & keys', keywords: 'save load forget count leaderboard top rank uses push pull keys scope',
    body: `
Memory is what your bot remembers between runs: coins, scores, notes, a pet's name. It's saved on ZeeT's server, for **your bot only**.

## Keys
Every memory has a key. The start of the key says **whose** it is:
| Key | Whose | Example |
| name | the whole bot, every room | {count+:cookies} |
| me.name | the person using it | {count+:me.coins} |
| target.name | the person they picked | {count+(5):target.coins} |
| room.name | this room | {save(room.topic):games} |

The rest of the key is small letters, numbers, \`-\` and \`_\` (32 max). It can be built from blocks: \`room.note-{1}\`.

## Blocks
\`\`\`zts
{save(me.color):purple}{load:me.color} · {count+:me.clicks}{count+:me.clicks}{count:me.clicks} clicks · {count-(1):me.clicks}{count:me.clicks}
\`\`\`

| Block | Does |
| {save(key):value} | remembers a value (300 letters) |
| {load:key} | reads it (empty if never saved) |
| {forget:key} | deletes it |
| {count+:key}, {count+(5):key} | adds 1 (or 5) to a counter |
| {count-(2):key} | takes away |
| {count:key} | the counter's number (0 if never used) |
| {push(key):item}, {pull(key):item} | add to / take from a saved list |
| {uses} | how many times this command has run |

## Leaderboards
\`{top(coins):5}\` lists the top 5 people by their \`me.coins\`. \`{rank:coins}\` says where the person using it is.

\`\`\`
{cardtitle:Richest in town}{top(coins):5}
You're {rank:coins}
\`\`\`

## Limits
Up to 500 memories per bot. Test runs use pretend memory. See and wipe your real memory in the Studio's **Memory** tab.

> Coins in your bot are just for fun. They're not ZeeT Aura and can't buy anything in the Swag shop.
`
  },
  // ------------------------------------------------------------ Cards
  {
    id: 'card', group: 'Cards & buttons', title: 'The card', keywords: 'title icon color colour theme field footer embed only-me silent ephemeral',
    body: `
Every reply is a **card** (like a Discord embed). The script's text is the card's main text. These blocks change the rest:

\`\`\`zts
{cardtitle:Match results}{icon:trophy}{color:gold}{theme:gold}{field(Winner):{me}}{field(Score):{num:10-99}}{footer:GG everyone}Big game today!
\`\`\`

| Block | Does |
| {cardtitle:…} | the big title (commands default to /name) |
| {icon:name} | the icon. See the list below |
| {color:pink} or {color:#ff66aa} | the stripe color |
| {theme:neon} | a whole card skin |
| {field(Label):value} | a labelled box (8 max) |
| {footer:…} | small print at the bottom |
| {only-me} | only the person who used it sees the card |
| {silent} | no card at all (the script still runs) |

## Colors
purple, pink, red, orange, yellow, green, teal, blue, indigo, gray, white, black, gold, or any \`#rrggbb\`.

## Themes
default, neon, candy, galaxy, retro, terminal, gold, ocean, forest, sunset, ice, lava. The **Look packs** in Templates show them off.

## Icons
trophy, brain, dices, flame, star, heart, zap, gift, rocket, crown, coins, wallet, store, cookie, cat, dog, party, hand, list, hash, gamepad, lightbulb, chat, note, sparkles, music, camera, sun, moon, snowflake, ghost, skull, smile, laugh, bot, bell, clock, calendar, map, flag, target, sword, shield, wand, bug, terminal, code, package, waves, candy, pizza, cake, medal, award, eye, lock, key, mail, play, megaphone, book, globe, plane, car, tree, flower, leaf, fish, bird, coffee, headphones, film, palette, pencil, puzzle, gem, castle… and more.

> Cards are checked against ZeeT's server, so everyone sees the **real** tag. Text is up to 1,500 letters and gets a kid-safe word filter.
`
  },
  {
    id: 'buttons', group: 'Cards & buttons', title: 'Buttons', keywords: 'button style data components',
    body: `
\`{button(Label|style|data):file}\` puts a button on the card. Tapping it runs \`buttons/file.zts\`.

\`\`\`zts
{cardtitle:Pick a door}Which one, {me}?{button(Door 1|purple|1):door}{button(Door 2|blue|2):door}{button(Run away|red):flee}
\`\`\`

- **Label**: the button text (40 letters).
- **Style**: purple (default), blue, green, red or gray. Discord names work too: primary, secondary, success, danger.
- **Data**: a little bit of text the button carries. In the button file it's \`{data}\`. Great for one file that handles many buttons.
- Up to 5 buttons per card.

## The button file
\`buttons/door.zts\`:
\`\`\`
{if({data}={num:1-2}):🎉 {me} found the treasure behind door {data}!|💨 Door {data} was empty, {me}.}
\`\`\`

In a button file, \`{me}\` is the person who **tapped**, not the one who made the card.

## Buttons that make more buttons
A button file can put buttons on its own card. The cookie clicker template does this, so the button is always on the newest card.

## Safety
Only buttons that were really on your bot's card work, with the exact data they had. Nobody can make up a button. Use \`{require}\` or check \`{me}\` in the button file if only some people should tap it.
`
  },
  {
    id: 'menus', group: 'Cards & buttons', title: 'Menus & forms', keywords: 'select menu dropdown picked ask form modal input',
    body: `
## Pick menus
\`{menu(Placeholder|file):option1|option2|…}\` adds a pick menu (up to 25 options). Picking runs \`buttons/file.zts\` with \`{picked}\`.

\`\`\`zts
{cardtitle:Ice cream shop}What flavor?{menu(Choose a flavor|scoop):Vanilla|Chocolate|Mint|Bubblegum}
\`\`\`

\`buttons/scoop.zts\`:
\`\`\`
{me} got a {picked} cone 🍦
\`\`\`

## Forms
\`{ask(Question?|Button label):file}\` adds a button that opens a small text box (200 letters). Sending runs \`buttons/file.zts\` with \`{input}\`.

\`\`\`zts
{cardtitle:Fortune teller}Tell me your wish…{ask(What do you wish for?|Wish):wish}
\`\`\`

\`buttons/wish.zts\`:
\`\`\`
🔮 {me} wished for "{input}". The crystal ball says: {random:yes|soon|not yet}
\`\`\`

> Form answers go through the kid-safe filter. Never ask people for personal info (real name, address, school, phone, passwords). Creators will send it back.
`
  },
  {
    id: 'extras', group: 'Cards & buttons', title: 'Polls, reactions & inbox notes', keywords: 'poll react reaction emoji dm inbox',
    body: `
## {poll}
\`{poll:Question?|Option 1|Option 2}\` starts a real ZeeT poll in the room (2 to 6 options).

\`\`\`zts
Movie night!{poll:What are we watching?|Comedy|Horror|Cartoon}
\`\`\`

## {react}
\`{react:🔥}\` floats an emoji up the room, like when someone taps a reaction. 3 per run.

## {dm}
\`{dm:text}\` sends a note to the inbox of the person who used the command. Only them, nobody else, once per run.

\`\`\`zts
{dm:Psst… the secret word is {random:banana|rocket|noodle}}{only-me}Check your inbox 👀
\`\`\`
`
  },
  // ------------------------------------------------------------ Events
  {
    id: 'join', group: 'Events', title: 'Welcome messages', keywords: 'join welcome greet event',
    body: `
\`events/join.zts\` runs when someone joins one of your bot's rooms **for the first time** (once per person per room).

\`\`\`zts
{cardtitle:Welcome to {room}!}{theme:candy}Everyone say hi to {me}! 👋 You're visitor #{count+:visitors}{count:visitors}{button(Wave|green|{me}):wave}
\`\`\`

- \`{me}\` is the person who joined. \`{room}\` is the room.
- Welcomes don't have options or \`{args}\`.
- The **Welcome crew** template is a good start.
`
  },
  {
    id: 'triggers', group: 'Events', title: 'Auto replies (triggers)', keywords: 'autoresponder trigger message words match',
    body: `
\`events/message.zts\` lets your bot answer normal chat messages (not / commands) that have a trigger word. Carl-bot calls these autoresponders.

\`\`\`
---
triggers: gm, good morning, gn
match: word
---
{if({contains(gn):{message}}=true):Night night {me} 🌙|GM {me} ☀️}
\`\`\`

## Settings
- \`triggers:\` words or short phrases, split by commas (20 max, 2 to 40 letters each).
- \`match:\` how a message has to match:
| match | Fires when the message… |
| word | has the trigger as a whole word (default). "gm all" yes, "gmail" no |
| start | starts with it |
| exact | is exactly it |
| anywhere | has it anywhere, even inside a word |

\`{message}\` is the whole message.

## Slow-down
Auto replies fire at most once every 8 seconds per room, so nobody can spam them.
`
  },
  // ------------------------------------------------------------ Rules
  {
    id: 'rules', group: 'Rules & reuse', title: 'Cooldowns & permissions', keywords: 'cooldown require blacklist who permission rank admin mod owner',
    body: `
## Cooldowns
In the header, \`cooldown: 30s\` means each person waits 30 seconds between uses. Or use the block anywhere in your script:

| Block | Who waits |
| {cooldown:1m} | each person |
| {cooldown(room):1m} | everyone in this room |
| {cooldown(bot):1h} | everyone, everywhere |
| {cooldown:5m|Chill, {wait} left} | with your own message. {wait} is the time left |

Times: \`s\`, \`m\`, \`h\`, \`d\` (7 days max). Too soon? Only that person sees the message, and the script stops.

\`\`\`zts
{cooldown:10s|Easy there! {wait} to go}You may pass, {me}.
\`\`\`

## Who can use it
Room ranks: **owner** > **admin** > **mod** > **member**.
| Use | Allows |
| who: mods (header) | the whole command: mods and up |
| {require(admins)} | from this point: admins and up |
| {require(mods|@maya):Only mods!} | mods, plus @maya, with your message |
| {blacklist(@leo):Not you, Leo} | everyone except these |

Words you can use: everyone, members, mods, admins, roomowner, owner (the bot's owner, you), and @handles.

\`\`\`zts
{require(admins):Only admins can start the party}🎉 Party mode ON
\`\`\`

> You (the bot's owner) count as an admin in rooms your bot is in.
`
  },
  {
    id: 'lib', group: 'Rules & reuse', title: 'Reusing code (lib/ and {use})', keywords: 'use import include lib library',
    body: `
Put code you use a lot in \`lib/\`, then pull it in with \`{use:name}\`. It runs right where you put it, with the same variables.

\`lib/sign.zts\`:
\`\`\`
{footer:— {bot}, at your service}{color:purple}
\`\`\`

Any command:
\`\`\`
Hello {me}!{use:sign}
\`\`\`

- \`{import:name}\` and \`{include:name}\` do the same thing.
- A lib file can \`{use}\` another one, up to 3 deep.
- **Look packs** in Templates are lib files: \`lib/look.zts\` holds a whole card style. Add \`{use:look}\` to your scripts and change the style in one place.
`
  },
  // ------------------------------------------------------------ Templates
  {
    id: 'templates', group: 'Templates', title: 'Templates & looks', keywords: 'import pack starter economy giveaway games welcome pet notes look theme css',
    body: `
Templates are ready-made files you copy into your bot. Change anything you want.

## Adding one
- Studio → **Templates** → **Add to my bot**, or
- type \`/zts import economy\` in any chat (\`/zts templates\` lists them).

If you already have a file with the same name, the Studio asks before replacing it. Templates go into your **drafts**. Test them and submit like your own code.

## Script packs
| Pack | Gives you |
| starter | /hello, /hug, /dicebattle and lib/sign |
| welcome | a join welcome with a wave button, /rules |
| economy | /daily, /work, /coins, /pay, /rich, /store with a menu |
| giveaway | /giveaway, an Enter button, /draw |
| games | /shoot (rock paper scissors), /number, /toss with buttons |
| clicker | /cookie: a shared room cookie counter |
| ideas | /idea with a form, /ideas |
| replies | auto replies for gm, gn and ily |
| pet | /pet: feed and play with a room pet |
| notes | /note: saved room notes, like Carl-bot tags |

## Look packs
\`/zts import look:neon\` adds \`lib/look.zts\` with a card style. Looks: neon, galaxy, candy, terminal (hacker), retro, gold, ocean, lava. Then write \`{use:look}\` in any script.
`
  },
  {
    id: 'recipes', group: 'Templates', title: 'Recipes', keywords: 'examples ideas snippets',
    body: `
Small tricks to copy.

## Magic 8 ball
\`\`\`zts
🎱 {random:Yes!|No way|Ask again later|It is certain|Don't count on it|Lowkey yes}
\`\`\`

## Rate something
\`\`\`zts
I rate {if({args}=):you|{args}} {num:0-10}/10 {random:🔥|✨|💀}
\`\`\`

## Ship two people
\`\`\`zts
{=(a):{someone}}{=(pct):{num:0-100}}{me} 💞 {a}: {pct}% {if({pct}>80):soulmates!|{if({pct}>40):cute|oof}}
\`\`\`

## Daily streak
\`\`\`
---
cooldown: 20h
---
{if({load:me.last}=):|{if({math:{unix}-{load:me.last}}>172800):{save(me.streak):0}|}}
{count+:me.streak}{save(me.last):{unix}}
🔥 {me} is on a {count:me.streak} day streak!
\`\`\`

## Room counter goal
\`\`\`
{count+:room.hype}{if({count:room.hype}>=100):🎉 HYPE GOAL REACHED!{save(room.hype):0}|Hype: {count:room.hype}/100}
\`\`\`

## Quiz with buttons
\`commands/quiz.zts\`:
\`\`\`
{cardtitle:Quick quiz}What's the biggest planet?
{button(Mars|gray|no):quiz-answer}{button(Jupiter|gray|yes):quiz-answer}{button(Venus|gray|no):quiz-answer}
\`\`\`
\`buttons/quiz-answer.zts\`:
\`\`\`
{if({data}=yes):✅ {me} got it! Jupiter{count+:me.quiz}|❌ Not that one, {me}}
\`\`\`
`
  },
  // ------------------------------------------------------------ Reference
  {
    id: 'reference', group: 'Reference', title: 'Block reference', keywords: 'all blocks list cheat sheet',
    body: `
Every block in ZTS. Search at the top to filter.

{{BLOCKS}}
`
  },
  {
    id: 'zts-cmd', group: 'Reference', title: 'The /zts command',
    body: `
| Command | Does |
| /zts or /zts docs | opens these docs. /zts docs buttons opens a page |
| /zts studio | opens your Studio |
| /zts templates | lists templates |
| /zts import <name> | copies a template into your drafts (look packs: look:neon) |
| /zts run <script> | tries a bit of ZTS. Only you see it, nothing is saved |
| /zts blocks | a quick list of every block |

\`/studio\` and \`/docs\` are shortcuts.

\`\`\`
/zts run {upper:{me}} rolled {dice:2d6}
\`\`\`
`
  },
  {
    id: 'limits', group: 'Reference', title: 'Limits',
    body: `
| Thing | Limit |
| Files per bot | 60 |
| Commands per bot | 25 (plus 5 aliases each) |
| File size | 4,000 bytes |
| Options per command | 10 |
| Card text | 1,500 letters |
| Card title | 80 letters |
| Fields | 8 |
| Buttons | 5 per card |
| Menu options | 25 |
| Form answers | 200 letters |
| {repeat} | 25 times |
| {use} depth | 3 |
| Script steps | 20,000 per run (stops endless loops) |
| Memories | 500 per bot, 300 letters each |
| Cooldowns | up to 7 days |
| Runs | 20 per minute per person per bot |
| Auto replies | 1 per 8 seconds per room |
| Guest bots | 5 per room |
`
  },
  {
    id: 'review', group: 'Reference', title: 'Getting checked', keywords: 'review approve declined safety rules creator',
    body: `
Every version of every bot is read by a ZeeT creator before it goes live. ZeeT is for young people, so the rules are simple:

## Approved ✅
- Games, jokes, hype, compliments, trivia, pets, economies, welcomes
- Mild roasts between friends that aren't mean about who someone is

## Sent back ↩️
- Swearing, mean or scary stuff, bullying, or anything about bodies, dating or adult topics
- Asking for personal info: real names, addresses, schools, phone numbers, passwords, photos
- Spam: cards that try to flood the chat, or triggers on very common words ("the", "lol")
- Pretending to be ZeeT, a creator, or another person's bot
- Fake rewards: claiming to give Aura, Swag shop items or real money

If yours comes back, the note says why. Fix it and submit again. Your last approved version keeps working meanwhile.

> Creators can't check their own bots. Another creator has to.
`
  },
  {
    id: 'carlbot', group: 'Reference', title: 'Coming from Carl-bot', keywords: 'tagscript discord compare migrate',
    body: `
ZTS is inspired by Carl-bot's TagScript, so most things carry over.

| Carl-bot | ZTS |
| {user}, {user(name)} | {me} |
| {target} | {target} (first person option or @mention) |
| {args}, {1}, {2+} | the same |
| {server} / {channel} | {room} |
| {random:a~b}, {rand:…} | {random:a|b} (weights: 2*a|1*b) |
| {range:1-10} | {num:1-10} (range works too) |
| {50:yes|no} | {chance(50):yes|no} |
| {if(a==b):x|y}, {any}, {all} | the same |
| {=(var):value}, {var} | the same |
| {math:…} / {m:…} | the same |
| {lower} {upper} {replace} {join} {list} {index} {in} {contains} | the same idea |
| {cooldown} | {cooldown:30s} or the header |
| {require} {blacklist} | the same, with ranks: mods, admins… |
| {embed(title):…} | {cardtitle}, {color}, {field}, {footer}, or a theme |
| {dm} | {dm} (to their ZeeT inbox) |
| {react} | {react} (floats in the room) |
| {silent}, {delete} | {silent} |
| {strf}, {td} | {time}, {date}, {day}, {unix}, {ago} |
| tag + tag box | commands/ files (or the notes template) |
| autoresponders | events/message.zts |
| welcome messages | events/join.zts |

## Only in ZTS
Option types with checks (person, number, choice, yesno), saved memory per person and per room, counters and leaderboards, buttons, pick menus, forms, polls, themes, a test runner, templates and reusable lib files.

## Not in ZTS (yet)
Roles and reaction roles (ZeeT rooms use ranks instead), changing other people's ranks, deleting messages, timers that run by themselves (reminders: use \`/remind\`), and anything that reaches the internet.
`
  },
  {
    id: 'faq', group: 'Reference', title: 'FAQ & fixes', keywords: 'error troubleshooting help problem',
    body: `
## My block shows up as typed, like {wobble}
That block doesn't exist, or a variable wasn't set. Check the spelling, and set variables with \`{=(name):…}\` before using them.

## "1 { without a }"
A bracket is missing. Count them, or look at where the colors stop making sense.

## My command doesn't show in the / menu
- Is it **live**? (Studio top bar)
- Is your bot in this room? Your rooms: switch on "My bot runs my rooms". Other rooms: verified + approved.
- Is the name one of ZeeT's own commands? Those win.

## "Your script is doing too much"
You hit 20,000 steps, usually from \`{repeat}\` inside \`{repeat}\`. Make it smaller.

## Button says "That card is too old"
Cards from tests and some very old cards can't run buttons. Run the command again.

## Why do my changes not work in rooms?
Rooms only run your **approved** version. Submit your changes and wait for the check.

## Coins reset?
Memory only resets if you wipe it in the Memory tab. Test runs use separate pretend memory.

## Can my bot give people Aura?
No. Bot coins are just for fun inside your bot.
`
  },
  {
    id: 'changelog', group: 'Reference', title: 'Changelog',
    body: `
## ZTS 1.0 (ZeeT 0.21.0)
- ZeeTScript launches: 90+ blocks, options, memory, buttons, menus, forms, polls, themes
- Bot Studio with files, hints, test runs, templates and memory
- Welcome events and auto replies
- 10 script templates and 8 look packs
- These docs
`
  }
]

export const DOC_GROUPS = [...new Set(DOCS.map((d) => d.group))]
