import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { Profile } from '../lib/supabase'
import { app, updateProfile, toast } from '../lib/app'
import { GAMES, PLATFORMS, PLATFORM_ICON, connectSpotify, disconnectSpotify, spotifyAvailable, spotifyLinked, resolveSteam } from '../lib/nowplaying'
import { Sheet, Toggle } from './kit'

/** small "now playing" lines under a friend */
export function NowPlayingLine({ p, compact }: { p: Profile; compact?: boolean }) {
  const fresh = (at?: number) => at && Date.now() - at < 6 * 3600 * 1000
  const music = p.show_listening && p.listening && fresh(p.listening.at) ? p.listening : null
  const game = p.show_game && p.game && fresh(p.game.at) ? p.game : null
  if (!music && !game) return p.status_text ? <div className="tiny sub">{p.status_text}</div> : null
  return (
    <div className="col" style={{ gap: 3 }}>
      {music && (
        <a className="row tiny" href={music.url} target="_blank" rel="noreferrer" style={{ color: 'var(--text)', textDecoration: 'none', gap: 6 }} onClick={(e) => !music.url && e.preventDefault()}>
          {music.art ? <img src={music.art} alt="" style={{ width: 18, height: 18, borderRadius: 4 }} /> : <span>🎵</span>}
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
          <span>{PLATFORM_ICON[game.platform] || '🎮'}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Playing <b>{game.title}</b>
            {!compact && <span className="sub"> · {game.platform}</span>}
          </span>
        </div>
      )}
    </div>
  )
}

/** edit my music + game status */
export function NowPlayingEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const [tab, setTab] = useState<'game' | 'music'>('game')
  const [q, setQ] = useState('')
  const [platform, setPlatform] = useState(me?.game?.platform || 'PC')
  const [track, setTrack] = useState('')
  const [artist, setArtist] = useState('')
  const [steam, setSteam] = useState(me?.steam_id || '')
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
          🎮 Game
        </button>
        <button className={'chip' + (tab === 'music' ? ' on' : '')} onClick={() => setTab('music')}>
          🎵 Music
        </button>
      </div>
      {tab === 'game' ? (
        <div className="col">
          {me.game && (
            <div className="card row between" style={{ padding: 12 }}>
              <span>
                {PLATFORM_ICON[me.game.platform]} <b>{me.game.title}</b> <span className="sub small">· {me.game.platform}</span>
              </span>
              <button className="btn sm" onClick={() => updateProfile({ game: null })}>
                Stop
              </button>
            </div>
          )}
          <div className="tabs">
            {PLATFORMS.map((p) => (
              <button key={p} className={'chip' + (platform === p ? ' on' : '')} onClick={() => setPlatform(p)}>
                {PLATFORM_ICON[p]} {p}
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
          <h3>🚂 Link Steam (automatic)</h3>
          <p className="tiny sub">Paste your Steam profile link or ID. Your Steam profile and game details must be public. PlayStation and Xbox don't offer a public way to share this, so pick those games above.</p>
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
                if (!id) return toast('Could not find that Steam profile (or Steam is not set up yet)', '🚂')
                await updateProfile({ steam_id: id })
                toast('Steam linked!', '🚂')
              }}
            >
              {me.steam_id ? 'Update' : 'Link'}
            </button>
          </div>
          <div className="setrow">
            <span className="grow">Show my game to friends</span>
            <Toggle on={me.show_game} onChange={(v) => updateProfile({ show_game: v })} />
          </div>
        </div>
      ) : (
        <div className="col">
          {me.listening && (
            <div className="card row between" style={{ padding: 12 }}>
              <span>
                🎵 <b>{me.listening.track}</b> <span className="sub small">· {me.listening.artist}</span>
              </span>
              <button className="btn sm" onClick={() => updateProfile({ listening: null })}>
                Clear
              </button>
            </div>
          )}
          <div className="card" style={{ background: '#1db95422', borderColor: '#1db95466' }}>
            <h3>🟢 Spotify</h3>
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
                {!spotifyAvailable() && <p className="tiny sub">Spotify linking turns on once the ZeeT Spotify app ID is added.</p>}
              </>
            )}
          </div>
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
            <span className="grow">Show my music to friends</span>
            <Toggle on={me.show_listening} onChange={(v) => updateProfile({ show_listening: v })} />
          </div>
        </div>
      )}
    </Sheet>
  )
}
