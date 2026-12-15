import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { sb, type Profile } from '../lib/supabase'
import { app, updateProfile, toast } from '../lib/app'
import { GAMES, PLATFORMS, PLATFORM_ICON, STREAM_PLATFORMS, connectSpotify, disconnectSpotify, spotifyAvailable, spotifyLinked, resolveSteam, checkSteam, myKeys, saveMyKeys, sharedSpotify, checkDiscord, type LanyardCheck } from '../lib/nowplaying'
import { Sheet, Toggle } from './kit'
import { Ico } from './icons'
import { Check, Radio } from 'lucide-react'
import { StatusLine } from './StatusEditor'

/** small "now playing" lines under a friend */
export function NowPlayingLine({ p, compact, noStatus }: { p: Profile; compact?: boolean; noStatus?: boolean }) {
  const fresh = (at?: number) => at && Date.now() - at < 6 * 3600 * 1000
  const music = p.show_listening && p.listening && fresh(p.listening.at) ? p.listening : null
  const game = p.show_game && p.game && fresh(p.game.at) ? p.game : null
  const stream = p.show_streaming !== false && p.streaming && fresh(p.streaming.at) ? p.streaming : null
  if (!music && !game && !stream) return noStatus ? null : <StatusLine p={p} className="tiny" />
  return (
    <div className="col" style={{ gap: 3 }}>
      {!noStatus && <StatusLine p={p} className="tiny" fallback={false} />}
      {stream && (
        <a className="row tiny np-live" href={stream.url} target="_blank" rel="noreferrer" style={{ gap: 6 }} onClick={(e) => !stream.url && e.preventDefault()}>
          <span className="live-dot" aria-hidden /> <b>LIVE</b>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {stream.title}
            {!compact && <span className="sub"> · {stream.platform}</span>}
          </span>
        </a>
      )}
      {music && (
        <a className="row tiny" href={music.url} target="_blank" rel="noreferrer" style={{ color: 'var(--text)', textDecoration: 'none', gap: 6 }} onClick={(e) => !music.url && e.preventDefault()}>
          {music.art ? <img src={music.art} alt="" style={{ width: 18, height: 18, borderRadius: 4 }} /> : <span><Ico e="🎵" /></span>}
          <span className="eq" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {music.track}
            {!compact && music.artist && <span className="sub"> · {music.artist}</span>}
          </span>
        </a>
      )}
      {game && (
        <div className="row tiny" style={{ gap: 6 }}>
          <span><Ico e={PLATFORM_ICON[game.platform] || '🎮'} /></span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Playing <b>{game.title}</b>
            {!compact && <span className="sub"> · {game.platform}</span>}
          </span>
        </div>
      )}
    </div>
  )
}

/** what someone is doing right now (fresh, and only what they chose to show) */
export function liveNow(p: Profile) {
  const fresh = (at?: number) => !!at && Date.now() - at < 6 * 3600 * 1000
  return {
    music: p.show_listening && p.listening && fresh(p.listening.at) ? { track: p.listening.track, artist: p.listening.artist, art: p.listening.art, url: p.listening.url } : null,
    game: p.show_game && p.game && fresh(p.game.at) ? { title: p.game.title, platform: p.game.platform } : null,
    stream: p.show_streaming !== false && p.streaming && fresh(p.streaming.at) ? { title: p.streaming.title, platform: p.streaming.platform, url: p.streaming.url } : null
  }
}

/** a fold-open setup walkthrough */
function Guide({ icon, title, sub, on, children }: { icon: string; title: string; sub?: string; on?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={'card guide' + (on ? ' linked' : '')} style={{ padding: 12 }}>
      <button className="row" style={{ width: '100%', textAlign: 'left', gap: 10 }} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span style={{ fontSize: 22 }}><Ico e={icon} /></span>
        <span className="grow">
          <b>{title}</b>
          {sub && <div className="tiny sub">{sub}</div>}
        </span>
        {on && (
          <motion.span className="linkpill" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 15 }}>
            <Check size={14} strokeWidth={3} /> Linked
          </motion.span>
        )}
        <span className="sub">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="col" style={{ marginTop: 10 }}>
          {children}
        </div>
      )}
    </div>
  )
}

/** ZeeT Chat invite: ZeeT Bot lives there and reads your Discord status, even with ZeeT closed */
export const ZEET_DISCORD = 'https://discord.gg/epneXG5BYm'

/** Discord (ZeeT Bot, or Lanyard as a backup): the one way to show Xbox, PlayStation and most PC games (Rockstar, Epic, Battle.net…) */
function DiscordGuide({ music }: { music?: boolean }) {
  const me = app.use((s) => s.me)!
  const [id, setId] = useState(me.discord_id || '')
  const [busy, setBusy] = useState(false)
  const [seen, setSeen] = useState<LanyardCheck | null>(null)
  /** ZeeT Bot saw this account online in the last few minutes? (it only sees ZeeT Chat members) */
  async function botSees() {
    const { data } = await sb.from('zt_profiles').select('presence_at').eq('id', me.id).maybeSingle()
    return !!data?.presence_at && Date.now() - Date.parse(data.presence_at) < 3 * 60e3
  }
  async function check(clean: string): Promise<LanyardCheck> {
    const [lan, bot] = await Promise.all([checkDiscord(clean), me.discord_id === clean ? botSees() : Promise.resolve(false)])
    if (lan.ok) return lan
    if (bot) return { ok: true }
    return { ok: false, why: me.discord_id === clean ? "ZeeT Bot can't see you yet. Join ZeeT Chat on Discord, make sure your status isn't Invisible, then give it 2 minutes." : 'Link it first, then join ZeeT Chat on Discord.' }
  }
  async function test() {
    const clean = (id || me.discord_id || '').trim()
    if (!/^\d{15,21}$/.test(clean)) return toast('Paste your Discord user ID first', '🤔')
    setBusy(true)
    setSeen(await check(clean))
    setBusy(false)
  }
  async function link() {
    const clean = id.trim()
    if (!clean) {
      await updateProfile({ discord_id: null })
      return toast('Discord unlinked', '💬')
    }
    if (!/^\d{15,21}$/.test(clean)) return toast("That's not a Discord user ID. It's only numbers (see step 4)", '⚠️')
    setBusy(true)
    // ZeeT Bot picks new links up within 2 minutes, so linking doesn't need Lanyard any more
    await updateProfile({ discord_id: clean })
    const c = await checkDiscord(clean)
    setBusy(false)
    setSeen(c.ok ? c : null)
    toast(c.ok && c.game ? `Linked, bet. Right now you're playing ${c.game} (${c.platform})` : 'Linked, bet. Join ZeeT Chat on Discord and your game shows up within 2 minutes', '🎮')
  }
  return (
    <Guide icon="💬" title={music ? 'Spotify through Discord' : 'Xbox, PlayStation & PC (through Discord)'} sub={me.discord_id ? 'Linked' : music ? "No Spotify app needed if your Spotify is connected to Discord" : 'Covers Xbox, PlayStation, Rockstar, Epic, Battle.net, Minecraft…'} on={!!me.discord_id}>
      <ol className="steps small">
        {!music && (
          <li>
            In Discord go to <b>User Settings → Connections</b> and add <b>Xbox</b> and/or <b>PlayStation Network</b>. Turn on <b>Display on profile</b> and <b>Display … as your status</b>. PC games show automatically while Discord is open.
          </li>
        )}
        {music && (
          <li>
            In Discord go to <b>User Settings → Connections</b>, add <b>Spotify</b>, and turn on <b>Display Spotify as your status</b>.
          </li>
        )}
        <li>
          Join <b>ZeeT Chat</b>, our Discord server:{' '}
          <a href={ZEET_DISCORD} target="_blank" rel="noreferrer">
            {ZEET_DISCORD.replace('https://', '')}
          </a>
          . ZeeT Bot lives there: it keeps your card live even when ZeeT is closed, and gives you the ZeeT Gang role.
        </li>
        <li>
          Turn on <b>Developer Mode</b>: on a computer it's <b>User Settings → Advanced</b>; on a phone, tap your picture (bottom right) → <Ico e="⚙" /> → <b>Advanced</b>.
        </li>
        <li>
          Copy your ID: on a computer, right-click your name (bottom left) → <b>Copy User ID</b>. On a phone, open your profile → <b>⋯</b> → <b>Copy User ID</b>. Paste it here:
        </li>
      </ol>
      <div className="row">
        <input className="in grow" inputMode="numeric" placeholder="Discord user ID (numbers)" value={id} onChange={(e) => setId(e.target.value)} />
        <button className="btn" disabled={busy} onClick={link}>
          {busy ? 'Checking…' : me.discord_id ? 'Update' : 'Link'}
        </button>
      </div>
      <button className="btn sm ghost" disabled={busy} onClick={test}>
        <Ico e="🔍" /> Check what ZeeT can see
      </button>
      {seen && (
        <div className={'card small linkresult ' + (seen.ok ? 'good' : 'bad')}>
          {!seen.ok ? (
            <><Ico e="❌" /> {seen.why}</>
          ) : seen.game ? (
            <><span className="okdot"><Check size={14} strokeWidth={3} /></span> Working. Right now you're playing <b>{seen.game}</b> ({seen.platform}).</>
          ) : seen.song ? (
            <><span className="okdot"><Check size={14} strokeWidth={3} /></span> Working. Right now you're listening to <b>{seen.song}</b>.</>
          ) : (
            <><span className="okdot"><Check size={14} strokeWidth={3} /></span> ZeeT can see you. Nothing playing right now: start a game or a song and check again.</>
          )}
        </div>
      )}
      <p className="tiny sub">ZeeT Bot only reads your status (game, music, stream) while you're in ZeeT Chat and your ID is linked here. Leave the server or clear the ID to stop it. Already in the Lanyard server? That still works too, but only while ZeeT is open. Your Discord status must not be Invisible. Xbox and PlayStation only report through Discord.</p>
    </Guide>
  )
}

/** edit my music + game status */
export function NowPlayingEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const [tab, setTab] = useState<'game' | 'music' | 'live'>('game')
  const [stTitle, setStTitle] = useState(me?.streaming?.title || '')
  const [stPlat, setStPlat] = useState(me?.streaming?.platform || 'Twitch')
  const [stUrl, setStUrl] = useState(me?.streaming?.url || '')
  const [q, setQ] = useState('')
  const [platform, setPlatform] = useState(me?.game?.platform || 'PC')
  const [track, setTrack] = useState('')
  const [artist, setArtist] = useState('')
  const [steam, setSteam] = useState(me?.steam_id || '')
  const [steamKey, setSteamKey] = useState('')
  const [steamSeen, setSteamSeen] = useState<Awaited<ReturnType<typeof checkSteam>> | null>(null)
  const [spId, setSpId] = useState('')
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? GAMES.filter((g) => g.toLowerCase().includes(s)).slice(0, 30) : GAMES.slice(0, 40)
  }, [q])
  if (!me) return null
  const pick = (title: string) => {
    updateProfile({ game: { title, platform, at: Date.now(), source: 'manual' } })
    toast(`Now playing ${title}`, PLATFORM_ICON[platform] || '🎮')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Now playing">
      <div className="tabs" style={{ marginBottom: 12 }}>
        <button className={'chip' + (tab === 'game' ? ' on' : '')} onClick={() => setTab('game')}>
          <Ico e="🎮" /> Game
        </button>
        <button className={'chip' + (tab === 'music' ? ' on' : '')} onClick={() => setTab('music')}>
          <Ico e="🎵" /> Music
        </button>
        <button className={'chip' + (tab === 'live' ? ' on' : '')} onClick={() => setTab('live')}>
          <Ico i={Radio} /> Streaming
        </button>
      </div>
      {tab === 'live' ? (
        <div className="col">
          {me.streaming && (
            <div className="card row between" style={{ padding: 12 }}>
              <span><span className="live-dot" aria-hidden /> <b>{me.streaming.title}</b> <span className="sub small">· {me.streaming.platform}</span></span>
              <button className="btn sm" onClick={() => updateProfile({ streaming: null })}>End</button>
            </div>
          )}
          <div className="tabs">
            {STREAM_PLATFORMS.map((p) => (
              <button key={p} className={'chip' + (stPlat === p ? ' on' : '')} onClick={() => setStPlat(p)}>{p}</button>
            ))}
          </div>
          <input className="in" placeholder="What are you streaming?" maxLength={120} value={stTitle} onChange={(e) => setStTitle(e.target.value)} />
          <input className="in" placeholder="Link to your stream (https://…)" maxLength={300} value={stUrl} onChange={(e) => setStUrl(e.target.value.trim())} inputMode="url" />
          <button
            className="btn primary"
            disabled={!stTitle.trim() || (!!stUrl && !/^https:\/\/\S+$/.test(stUrl))}
            onClick={() => {
              updateProfile({ streaming: { title: stTitle.trim(), platform: stPlat, url: stUrl || undefined, at: Date.now(), source: 'manual' } })
              toast('You are live. Go off', '🔴')
              onClose()
            }}
          >
            <Ico i={Radio} /> Go live
          </button>
          <div className="tiny sub">If you stream through Discord's "Streaming" status (Twitch or YouTube), it shows up by itself once Discord is linked under Game.</div>
          <div className="setrow">
            <span className="grow">Show my stream to the gang</span>
            <Toggle on={me.show_streaming !== false} onChange={(v) => updateProfile({ show_streaming: v })} />
          </div>
        </div>
      ) : tab === 'game' ? (
        <div className="col">
          {me.game && (
            <div className="card row between" style={{ padding: 12 }}>
              <span>
                <Ico e={PLATFORM_ICON[me.game.platform]} /> <b>{me.game.title}</b> <span className="sub small">· {me.game.platform}</span>
              </span>
              <span className="row" style={{ gap: 6 }}>
                {me.game.source === 'discord' && (
                  <button className="btn sm ghost" title="Discord says you're playing this, but it's an app, not a game" onClick={() => { updateProfile({ np_ignore: [...new Set([...(me.np_ignore || []), me.game!.title])].slice(-50), game: null }); toast(`Got it, ${me.game!.title} won't show as a game`, '🙈') }}>
                    Not a game? Hide it
                  </button>
                )}
                <button className="btn sm" onClick={() => updateProfile({ game: null })}>
                  Stop
                </button>
              </span>
            </div>
          )}
          {!!me.np_ignore?.length && (
            <div className="tiny sub">
              Hidden Discord apps: {me.np_ignore.join(', ')} · <button className="linkbtn" onClick={() => updateProfile({ np_ignore: [] })}>show them again</button>
            </div>
          )}
          <div className="tabs">
            {PLATFORMS.map((p) => (
              <button key={p} className={'chip' + (platform === p ? ' on' : '')} onClick={() => setPlatform(p)}>
                <Ico e={PLATFORM_ICON[p]} /> {p}
              </button>
            ))}
          </div>
          <input className="in" placeholder="Search games or type any game…" value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim() && !GAMES.some((g) => g.toLowerCase() === q.trim().toLowerCase()) && (
            <button className="btn primary" onClick={() => pick(q.trim())}>
              Set "{q.trim()}"
            </button>
          )}
          <div className="col" style={{ gap: 4, maxHeight: 260, overflowY: 'auto' }}>
            {list.map((g, i) => (
              <motion.button key={g} className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => pick(g)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.01 }}>
                {g}
              </motion.button>
            ))}
          </div>
          <div className="sep" />
          <h3 style={{ marginBottom: 0 }}>Show it automatically</h3>
          <p className="tiny sub" style={{ marginTop: 0 }}>Hook up one of these once and your game updates by itself.</p>
          <DiscordGuide />
          <Guide icon="🚂" title="Steam" sub={me.steam_id ? 'Linked' : 'PC games on Steam'} on={!!me.steam_id}>
            <ol className="steps small">
              <li>
                Make your Steam profile public: Steam → your name → <b>Edit Profile → Privacy Settings</b>, set <b>My profile</b> and <b>Game details</b> to <b>Public</b>.
              </li>
              <li>
                Get your own free Steam key at{' '}
                <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">
                  steamcommunity.com/dev/apikey
                </a>
                . For “Domain” type <b>zeetchat.vercel.app</b>, tick the box, and press Register. If Steam says “too many requests”, wait an hour and try again. Your account needs a Steam Guard phone and at least $5 spent on Steam.
              </li>
              <li>Paste the key here (it's 32 letters and numbers, only you can see it):</li>
            </ol>
            <div className="row">
              <input className="in grow" placeholder={myKeys().steam_key ? 'Key saved ✓ (paste to replace)' : 'Steam Web API key'} value={steamKey} onChange={(e) => setSteamKey(e.target.value.trim())} autoComplete="off" />
              <button
                className="btn"
                disabled={!/^[A-Fa-f0-9]{32}$/.test(steamKey)}
                onClick={() =>
                  saveMyKeys({ steam_key: steamKey })
                    .then(() => (setSteamKey(''), toast('Steam key saved, locked in', '🔑')))
                    .catch((e) => toast(e.message, '⚠️'))
                }
              >
                Save
              </button>
            </div>
            <ol className="steps small" start={4}>
              <li>Paste your Steam profile link (or the 17-digit Steam ID) and press Link:</li>
            </ol>
            <div className="row">
              <input className="in grow" placeholder="steamcommunity.com/id/yourname" value={steam} onChange={(e) => setSteam(e.target.value)} />
              <button
                className="btn"
                onClick={async () => {
                  if (!steam.trim()) {
                    await updateProfile({ steam_id: null })
                    return toast('Steam unlinked', '🚂')
                  }
                  const id = await resolveSteam(steam)
                  if (!id) return toast(myKeys().steam_key ? 'Could not find that Steam profile' : 'Could not find that profile. Add your Steam key first, or paste the 17-digit ID', '🚂')
                  const c = await checkSteam(id)
                  setSteamSeen(c)
                  await updateProfile({ steam_id: id })
                  toast(c.ok ? `Steam linked as ${c.persona}, bet` : 'Steam linked, but: ' + c.why, '🚂')
                }}
              >
                {me.steam_id ? 'Update' : 'Link'}
              </button>
            </div>
            {me.steam_id && (
              <button className="btn sm ghost" onClick={async () => setSteamSeen(await checkSteam(me.steam_id!))}>
                <Ico e="🔍" /> Check what ZeeT can see
              </button>
            )}
            {steamSeen && (
              <div className={'card small linkresult ' + (steamSeen.ok ? 'good' : 'bad')}>
                {steamSeen.ok ? (
                  <><span className="okdot"><Check size={14} strokeWidth={3} /></span> Linked as <b>{steamSeen.persona}</b>. {steamSeen.game ? <>Playing <b>{steamSeen.game}</b> right now.</> : 'Start a game and it shows up within a minute.'}</>
                ) : (
                  <><Ico e="❌" /> {steamSeen.why}</>
                )}
              </div>
            )}
          </Guide>
          <div className="setrow">
            <span className="grow">Show my game to the gang</span>
            <Toggle on={me.show_game} onChange={(v) => updateProfile({ show_game: v })} />
          </div>
        </div>
      ) : (
        <div className="col">
          {me.listening && (
            <div className="card row between" style={{ padding: 12 }}>
              <span>
                <Ico e="🎵" /> <b>{me.listening.track}</b> <span className="sub small">· {me.listening.artist}</span>
              </span>
              <button className="btn sm" onClick={() => updateProfile({ listening: null })}>
                Clear
              </button>
            </div>
          )}
          <div className="card" style={{ background: '#1db95422', borderColor: '#1db95466' }}>
            <h3><Ico e="🟢" /> Spotify</h3>
            {spotifyLinked() ? (
              <div className="row between">
                <span className="small">Connected: what you play shows up live.</span>
                <button className="btn sm" onClick={disconnectSpotify}>
                  Disconnect
                </button>
              </div>
            ) : (
              <>
                <p className="small sub">Connect Spotify and your current song shows on your profile and in rooms.</p>
                <button className="btn" style={{ background: '#1db954', color: 'black' }} onClick={connectSpotify} disabled={!spotifyAvailable()}>
                  Connect Spotify
                </button>
                <p className="tiny sub">
                  {myKeys().spotify_client_id
                    ? 'Using your own Spotify app.'
                    : sharedSpotify()
                      ? "Using ZeeT's own Spotify app (yours as the creator)."
                      : 'Spotify needs your own free Spotify app (about 2 minutes). Set it up below, then press Connect.'}
                </p>
              </>
            )}
          </div>
          <Guide icon="🛠️" title="Use your own Spotify app" sub={myKeys().spotify_client_id ? 'Client ID saved' : 'Free, about 2 minutes'} on={!!myKeys().spotify_client_id}>
            <ol className="steps small">
              <li>
                Go to{' '}
                <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
                  developer.spotify.com/dashboard
                </a>{' '}
                and log in with your normal Spotify account. Accept the terms if it asks.
              </li>
              <li>
                Press <b>Create app</b>. Name it anything (like “My ZeeT”), any description.
              </li>
              <li>
                In <b>Redirect URIs</b> paste exactly <code>{location.origin}</code> and press Add.
              </li>
              <li>
                Under “Which API/SDKs are you planning to use?” tick <b>Web API</b>, agree, and press <b>Save</b>.
              </li>
              <li>
                Open the app's <b>Settings</b>, copy the <b>Client ID</b> (you don't need the secret) and paste it here:
              </li>
            </ol>
            <div className="row">
              <input className="in grow" placeholder={myKeys().spotify_client_id ? 'Saved ✓ (paste to replace)' : 'Client ID'} value={spId} onChange={(e) => setSpId(e.target.value.trim())} autoComplete="off" />
              <button
                className="btn"
                disabled={!/^[A-Za-z0-9]{32}$/.test(spId)}
                onClick={() =>
                  saveMyKeys({ spotify_client_id: spId })
                    .then(() => {
                      setSpId('')
                      disconnectSpotify()
                      toast('Bet, saved. Now press Connect Spotify', '🎵')
                    })
                    .catch((e) => toast(e.message, '⚠️'))
                }
              >
                Save
              </button>
            </div>
            <p className="tiny sub">Your own app is in “development mode”, which is fine: you're its owner, so it works for you.</p>
          </Guide>
          <DiscordGuide music />
          <h3>Or set it by hand</h3>
          <input className="in" placeholder="Song" value={track} onChange={(e) => setTrack(e.target.value)} />
          <input className="in" placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} />
          <button
            className="btn primary"
            disabled={!track.trim()}
            onClick={() => {
              updateProfile({ listening: { track: track.trim(), artist: artist.trim(), at: Date.now(), source: 'manual' } })
              onClose()
            }}
          >
            Set song
          </button>
          <div className="setrow">
            <span className="grow">Show my music to the gang</span>
            <Toggle on={me.show_listening} onChange={(v) => updateProfile({ show_listening: v })} />
          </div>
        </div>
      )}
    </Sheet>
  )
}
