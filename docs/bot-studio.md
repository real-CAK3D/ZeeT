# ZeeT Bot Studio (design)

Goal: bots on ZeeT should feel like Discord bots (Carl-bot, MEE6, Dank Memer): / commands with typed options, replies
everyone sees or only you see, buttons and pick-menus under the reply, cooldowns, who-can-use rules, welcome
messages and keyword auto-replies, and a memory (counters, lists). Each person's bot is a **small file tree**
they can open and edit, like a discord.js project, but written in a safe script so kids can't break anything
or hurt anyone.

## How Discord does it (what we copy)

| Discord | What it means | ZeeT version |
|---|---|---|
| Application (slash) command | `/name` with up to 25 typed options (text, number, user, choice), subcommands, autocomplete | `commands/<name>.zt`, options in its header |
| Interaction response | reply (public), **ephemeral** (only you), deferred, update the message | `reply: everyone` / `reply: only-me`, `{edit}` on button taps |
| Message components | buttons (5 styles, 5 per row), select menus (25 options), modals (forms); each has a `custom_id` that comes back on tap | `{button(...)}`, `{menu(...)}`, `{ask(...)}`; the id names a file in `buttons/` |
| 3-second rule | must answer fast or it fails | scripts have a step limit and run on the server in < 1 s |
| Permissions | who can use a command (roles, channels) | `who: everyone / owner / mods`, `{require(...)}` |
| Events (gateway) | member join, message create, reaction add | `events/join.zt`, `events/message.zt` (auto-replies) |
| Embeds | title, text, color, fields, image | our game card: title, text, icon, color |
| Carl-bot tags (TagScript) | `{args}` `{user}` `{random:a~b}` `{if(..):a|b}` `{=(x):..}` `{require}` `{cooldown}` `{embed}` `{redirect}` `{dm}` `{react}` | ZeeT Script blocks below, same idea and shape |

## A bot's file tree

```
my-bot/
  bot.json              name, face, vibe, color, about        (edit in the form, not by hand)
  commands/
    hello.zt            one / command per file
    cookie.zt
  buttons/
    eat.zt              what happens when someone taps a button that points here
  events/
    join.zt             someone joins your room  -> welcome message
    message.zt          keyword auto-replies (Carl-bot "triggers")
  memory/               read-only view of what the bot remembers ({count}, {save})
```

Limits: 25 commands, 25 buttons, 2 events, 4 KB per file, 200 memory keys.

## A command file

```
---
about: Give someone a cookie
options:
  who: person, required
  flavor: choice(choc, sugar, oatmeal)
cooldown: 30s per person
who: everyone
reply: everyone
---
{me} gave {who} a {flavor} cookie! {random:🍪|🥠|🧁}
{count+:cookies}That's {count:cookies} cookies so far.
{button(Eat it!, green):eat}
```

## ZeeT Script blocks

| Block | Does |
|---|---|
| `{me}` `{who}` `{room}` `{bot}` | names |
| `{<option>}` `{args}` `{arg:2}` | what the person typed |
| `{random:a|b|c}` `{num:1-100}` `{coin}` | chance |
| `{if(x = y):then|else}` (`=` `!=` `>` `<` `has`) | choices |
| `{set:x=...}` `{x}` | variables for this run |
| `{math:2*(3+4)}` | sums |
| `{count+:key}` `{count-:key}` `{count:key}` `{save:key=value}` `{load:key}` | the bot's memory |
| `{cooldown:30s}` `{cooldown:1m room}` | slow it down (per person, or per room) |
| `{require(owner|mods)}` | only these people |
| `{only-me}` | this reply is only for the person who ran it |
| `{title:...}` `{icon:...}` `{color:...}` | the card's look |
| `{button(label, color):file}` | a button (purple, green, red, gray) that runs `buttons/<file>.zt` |
| `{menu(placeholder):a|b|c -> file}` | a pick menu; the pick is `{picked}` |
| `{poll:question|a|b|c}` | a real ZeeT poll |
| `{stop}` | end here |

## How it runs (safe by design)

- **On the server, not on phones:** scripts run in the `zt-bot` edge function, never as JavaScript on anyone's phone. There is no `eval`, a step limit, and no network.
  - The result card is written to `zt_game_log`, so everyone sees it as **real** (the green check). Nobody can fake what a bot said.
  - Buttons send `{bot, file, card}` back to the same function, which checks the card is real before running the file.
- **Kid-safe:** every file goes through a word filter on save. Output is filtered again at run time, since options are typed by people.
- **Creator approval** (like bot games):
  - You edit a **draft** and tap **Submit**. A creator reviews the change, and approval makes it the **live** version.
  - Your own drafts run for you alone ("test mode", only-you replies). That way you can try them before anyone else sees.
- **Where it runs:** your bot runs your commands in **rooms you own** when "My bot runs my rooms" is on. Everywhere else, ZeeT Bot answers.
- **Templates:** "New from template" gives you working files to start from:
  - quiz, scramble, would you rather, spin the wheel (today's bot games)
  - welcome message, cookie counter, 8-ball, giveaway, role-call buttons

## Studio UI (bot sheet → "Open Studio")

- Left is a file tree with folders and a + to add a file. Right is the editor, with block hints when you type `{` and a live preview card.
- Top bar: **Test** (runs it as you, only you see it), **Submit for approval**, and a status chip: Draft, Waiting, Live or Needs changes.
- On phones the tree is a drop-down above the editor.
