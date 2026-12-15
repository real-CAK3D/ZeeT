# ZeeTBot for Discord: live status plan (future)

Discord app created 2026-12-14: Application ID `1582169819631849506` (public). The bot token
and client secret are NOT stored here: they go only on the bot machine / Supabase secrets.

Status: **BUILT in v0.45.0 (2026-12-14).** Code in `bot/`, running as the `zeetbot` systemd
service on garden-a1 (Oracle A1, 100.67.173.116, `~/zeetbot`). Gating uses the bot's Lock in
button and pickers in the welcome channel instead of Discord onboarding. Linking is still a typed
Discord ID (no OAuth yet; see "Connect Discord" below for the verified version).
Redeploy: copy the files to `~/zeetbot`, then `sudo systemctl restart zeetbot`.
Server layout: edit `bot/layout.mjs`, then run `node --env-file=.env setup.mjs` on the VM.
Logs: `journalctl -u zeetbot -f`.

**v0.46 additions (2026-12-14):** Community enabled; Discord onboarding (`bot/onboarding.mjs`) with 7
public default channels (wsg, welcome, rules, about-zeet, updates, changelog, ask-zeet-bot). The Hang
needs the Yapper role, Game Night needs Gamer (onboarding question "What are you here for?", required).
The bot posts welcome cards, mirrors zt_updates into changelog/updates (pings Drop Pings), and answers in
ask-zeet-bot / on @mention with a local AI: Ollama on garden-a1 (127.0.0.1:11434 only), llama3.2:3b with
llama-guard3:1b checking every question and answer. Connect Discord is a verified sign-in (zt-discord
edge function, identify scope, implicit grant; redirect https://zeetchat.vercel.app/discord).

Original plan below.

## Why

Live status on the ZeeT gamer card (game, rich presence, music, stream) only updates while
that person has ZeeT open. Their own device polls Lanyard (Discord) and `/api/steam`.
ZeeTBot replaces Lanyard with our own bot, so status stays live with the app closed and
updates instantly (push, not polling). Users no longer join a third-party server.

## How Discord presence reaches a bot

- A bot can only see the presence of users who **share a server with it**. A bot cannot be
  added to someone's account. "Add ZeeTBot" therefore means **join the ZeeT Discord server**.
  Lanyard works the same way.
- Discord itself detects the game:
  - PC: the desktop app matches running processes against known games (Registered Games).
  - Games with rich presence (e.g. FiveM) also send details and a start time.
  - PS5/Xbox: the user links PSN or Xbox in Discord → Connections and turns on
    "Display as your status".
- Steam is separate and keeps its own check (see the Lanyard-era server job idea below).

## Pieces

1. **Discord side (owner, about 10 min, free)**
   - Create the ZeeT Discord server.
   - Create the ZeeTBot application in the Discord developer portal.
   - Turn on the privileged intents **Presence** and **Server Members**. No verification
     is needed under 100 servers, and we only use one.
   - Invite the bot to the ZeeT server.
   - The bot token goes only on the machine that runs the bot (an env file there).
     Never in chat, the repo or the browser.
2. **"Connect Discord" in ZeeT**
   - Discord OAuth2 with the `identify` and `guilds.join` scopes.
   - The token exchange happens server-side: a new edge function (e.g. `zt-discord`)
     holds the client secret in Supabase function secrets.
   - Results:
     - stores the verified `discord_id` on `zt_profiles`, replacing the typed ID;
     - adds the user to the ZeeT server through the bot (`PUT /guilds/{id}/members/{user}`);
     - adds a Disconnect button that clears `discord_id` (the bot then ignores that user).
3. **ZeeTBot process (Node, discord.js)**
   - Gateway intents: Guilds, GuildMembers, GuildPresences.
   - On `presenceUpdate` (and once for everyone at startup):
     - map activities to the ZeeT shapes, then write them to `zt_profiles` with the
       service-role key (kept in the bot machine's env only);
     - write only when the value changed;
     - add a `presence_at` timestamp.
   - Activity mapping:
     - Playing → `game` (name, detail = details/state, at = timestamps.start);
     - Listening (Spotify) → `listening`;
     - Streaming → `streaming`;
     - Offline → clear.
   - Only users with a ZeeT profile whose `discord_id` matches, and who have
     show_game / show_listening / show_streaming on.
   - Reconnects automatically. A small health row (e.g. `zt_admin_services`
     bot_last_seen) lets the owner dashboard show whether the bot is up.
4. **App changes**
   - `nowLine` treats `presence_at` (fresh within a few minutes) or Discord online as live,
     not only `last_seen`.
   - `pollDiscord` (Lanyard) stays as a fallback for users not in the ZeeT server, or is
     removed once the bot is stable.
   - Settings: the Lanyard instructions become a Connect Discord button.
5. **Legal / safety**
   - The LEGAL_CHANGES entry and privacy text say: opt-in, what is read (game, music,
     stream status), where it is shown, and how to disconnect.
   - Discord requires users to be 13+. Hide Connect Discord for under-13 accounts.
   - The ZeeT Discord server needs moderation (rules, AutoMod) since it's a real
     community space.

## Hosting (must be always-on; Supabase edge functions can't hold a gateway connection)

| Option | Cost | Notes |
|---|---|---|
| nukebox (owner's always-on PC) | Free | Easiest. Status pauses if it's off. Run with pm2 or a Windows service so it restarts on reboot. |
| Oracle Cloud Always Free VM | Free | Always on. Sign-up needs a card for identity checks (not charged). |
| Render / Railway / Fly free plans | Not suitable | They sleep or are trial credit only. |

## Effort

About 1 to 1.5 releases: OAuth edge function, bot script, app and legal changes, tests.
Test with t_ users and a test Discord account. Never use the owner's passwords.

## Cheaper alternative if this waits a long time

A `zt-presence` edge function on pg_cron (every minute) that polls Lanyard plus Steam
GetPlayerSummaries for everyone. That's about one release, but it still depends on Lanyard
and isn't instant.
