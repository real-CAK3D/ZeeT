import { openZtsDocs, openStudio } from '../lib/zts/slash'
import { cardTheme } from '../lib/shop'
import { relayMonth } from '../call/ice'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { WhatsNew } from '../ui/WhatsNew'
import { COPYRIGHT, OWNER } from '../lib/brand'
import { motion } from 'motion/react'
import { app, go, updateProfile, toast, unblockUser, refreshMe } from '../lib/app'
import { APP_URL, sb, uploadImage, type Profile } from '../lib/supabase'
import { roles, isStaff } from '../lib/roles'
import { startTour } from '../ui/Tour'
import { setHelp } from '../ui/Help'
import { LegalSheet } from '../ui/Legal'
import type { DocId } from '../lib/legal'
import { BADGES, CARD_STYLES, SOCIALS, TAG_PLATFORMS, iconUrl } from '../lib/levels'
import { CARD_LABELS, MAX_CARDS, gamerCardImg, gamerCards, parseGamerCard, type GamerCard } from '../lib/gamercard'
import { ZeetCard } from '../ui/ZeetCard'
import { HeroFxPicker } from '../ui/HeroFx'
import { settings, defaultSettings } from '../lib/settings'
import { PALETTES, STYLES, HERO_STYLES, PARTICLE_COLORS, levelFor } from '../lib/theme'
import { JOIN_SOUNDS, sfx } from '../lib/sounds'
import { alerts, toggleAlert } from '../lib/alerts'
import { db } from '../lib/db'
import { pushSupported, enablePush, disablePush, syncPush, signOutDevice } from '../lib/push'
import { COMMIT, versionLabel, updates, applyUpdate, checkForUpdate } from '../lib/updates'
import { hasPasscode, setPasscode, clearPasscode, lockAfterMinutes, setLockAfterMinutes } from '../lib/passcode'
import { listDevices, getCam, levelMeter } from '../call/media'
import { Avatar, COLORS, EMOJIS, QR, Sheet, Toggle, confetti, openProfile, Name, RoleBadges } from '../ui/kit'
import { NowPlayingEditor, ConnectDiscord } from '../ui/NowPlaying'
import { BirthdayPick } from '../ui/AgeCheck'
import { Embed } from '../ui/Embed'
import { parseEmbed } from '../lib/embed'
import { VerifyButton, isProven } from '../ui/Verify'
import { SupportCenter } from '../ui/Support'
import { IdeasCenter } from '../ui/Ideas'
import { Ico } from '../ui/icons'
import { BackupSec } from '../ui/Backup'
import { backup, deviceCleared, removeBackup } from '../lib/backup'
import { TAP_LOOKS } from '../fx/Sparks'
import { HoloEditor } from '../ui/HoloEditor'
const ImageCropper = lazy(() => import('../ui/ImageCropper').then((m) => ({ default: m.ImageCropper })))
import { StatusEditor, StatusLine } from '../ui/StatusEditor'
import { activeStatus } from '../lib/presence'
import { SectionTabs, type TabGroup } from '../ui/SectionTabs'
import { NetCheck } from '../ui/NetCheck'
import { GetAndroidApp, hasWidgetApp, inAndroidApp, isAndroid } from '../ui/GetApp'

type Sec = 'profile' | 'account' | 'look' | 'av' | 'alerts' | 'privacy' | 'data' | 'access' | 'keys' | 'about' | 'support' | 'ideas' | 'news' | 'zts' | 'danger'
const SECS: [Sec, string][] = [
  ['profile', '🙂 Profile'],
  ['account', '👤 Account'],
  ['look', '🎨 Look & feel'],
  ['av', '🎥 Audio & video'],
  ['alerts', '🔔 Alerts'],
  ['privacy', '🔒 Privacy & lock'],
  ['data', '📶 Data & storage'],
  ['access', '♿ Accessibility'],
  ['keys', '⌨️ Shortcuts'],
  ['news', '🆕 What\'s new'],
  ['zts', '📚 ZTS docs'],
  ['ideas', '🐛 Ideas'],
  ['support', '🛟 Support'],
  ['about', '📲 Install & about'],
  ['danger', '⚠️ Danger zone']
]

const lbl = (id: Sec) => SECS.find((s) => s[0] === id)![1]
const SEC_GROUPS: TabGroup<Sec>[] = [
  { id: 'me', label: '🙂 Me', items: (['profile', 'account'] as Sec[]).map((id) => [id, lbl(id)]) },
  { id: 'look', label: '🎨 Look & sound', items: (['look', 'av', 'access'] as Sec[]).map((id) => [id, lbl(id)]) },
  { id: 'safe', label: '🔒 Alerts & privacy', items: (['alerts', 'privacy', 'data'] as Sec[]).map((id) => [id, lbl(id)]) },
  { id: 'help', label: '🛟 Help & more', items: (['news', 'zts', 'ideas', 'support', 'about', 'keys', 'danger'] as Sec[]).map((id) => [id, lbl(id)]) }
]

function Row({ title, desc, children }: { title: React.ReactNode; desc?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="setrow">
      <div className="grow">
        <div style={{ fontWeight: 700 }}>{title}</div>
        {desc && <div className="tiny sub">{desc}</div>}
      </div>
      {children}
    </div>
  )
}

export default function Settings() {
  // a "staff replied" notification opens straight on Support
  const [sec, setSec] = useState<Sec>(() => {
    const want = sessionStorage.getItem('zeet:settings-sec')
    sessionStorage.removeItem('zeet:settings-sec')
    return (want as Sec) || 'profile'
  })
  // jump to a section while Settings is already open (e.g. "See all ideas" from the bug button)
  useEffect(() => {
    const h = (e: Event) => setSec((e as CustomEvent).detail as Sec)
    window.addEventListener('zeet:settings-sec', h)
    return () => window.removeEventListener('zeet:settings-sec', h)
  }, [])
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <button className="iconbtn" onClick={() => go('home')} aria-label="Back">
          ←
        </button>
        <h1 style={{ margin: 0 }}>Settings</h1>
      </div>
      <SectionTabs groups={SEC_GROUPS} value={sec} onChange={setSec} />
      <motion.div key={sec} className="card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        {sec === 'profile' && <ProfileSec />}
        {sec === 'account' && <AccountSec onDanger={() => setSec('danger')} />}
        {sec === 'danger' && <DangerSec />}
        {sec === 'support' && <SupportCenter />}
        {sec === 'ideas' && <IdeasCenter />}
        {sec === 'news' && <WhatsNew />}
        {sec === 'zts' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>ZeeTScript (ZTS)</h3>
            <p className="sub">Teach your bot its own commands, buttons, games and welcomes. The docs explain every block with examples you can try.</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" onClick={() => openZtsDocs()}>Open the docs</button>
              <button className="btn ghost" onClick={() => openZtsDocs('quickstart')}>Quick start</button>
              <button className="btn ghost" onClick={() => openStudio()}>Open my Studio</button>
            </div>
          </div>
        )}
        {sec === 'look' && <LookSec />}
        {sec === 'av' && <AVSec />}
        {sec === 'alerts' && <AlertsSec />}
        {sec === 'privacy' && <PrivacySec />}
        {sec === 'data' && <DataSec />}
        {sec === 'access' && <AccessSec />}
        {sec === 'keys' && <KeysSec />}
        {sec === 'about' && <AboutSec />}
      </motion.div>
    </div>
  )
}

function ProfileSec() {
  const me = app.use((s) => s.me)!
  const [name, setName] = useState(me.display_name)
  const [st, setSt] = useState(false)
  const [np, setNp] = useState(false)
  const lvl = levelFor(me.xp)
  return (
    <div className="col">
      <div className="row">
        <Avatar emoji={me.avatar} color={me.color} size={72} url={me.avatar_url} flair={me.flair} uid={me.id} />
        <div>
          <div style={{ fontWeight: 900, fontSize: '1.2em' }}><Name p={me} /></div>
          <div className="sub small">@{me.handle} · <span className="lvl">LVL {lvl}</span> · {me.xp} XP</div>
        </div>
      </div>
      <button className="btn" onClick={() => openProfile(me.id)}><Ico e="👀" /> Preview my profile card</button>
      <ImagesEditor />
      <label className="small sub">Display name (shown with @{me.handle})</label>
      <div className="row">
        <input className="in grow" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
        <button className="btn" onClick={() => updateProfile({ display_name: name.trim() || me.display_name }).then(() => toast('Name saved', '✅'))}>Save name</button>
      </div>
      <AboutEditor />
      <label className="small sub">Status</label>
      <button className="card tap row statusbtn" onClick={() => setSt(true)}>
        <div className="grow" style={{ textAlign: 'left' }}>
          <StatusLine p={me} fallback={false} />
          {!activeStatus(me.presence) && <span className="sub small">Set a status, a countdown, or Busy so calls don't ring</span>}
        </div>
        <Ico e="✏️" />
      </button>
      <StatusEditor open={st} onClose={() => setSt(false)} />
      <button className="btn" onClick={() => setNp(true)}><Ico e="🎮" /> <Ico e="🎵" /> Now playing (games & music)</button>
      <button className="btn" onClick={() => window.dispatchEvent(new CustomEvent('zeet:bot'))}><Ico e="🤖" /> My ZeeT Bot & commands</button>
      <label className="small sub" id="ava-label">Avatar emoji</label>
      <AvatarPick value={me.avatar} onPick={(e) => updateProfile({ avatar: e })} />
      <div className="row wrap" style={{ gap: 8 }}>
        {COLORS.map((c) => (
          <button key={c} onClick={() => updateProfile({ color: c })} style={{ width: 30, height: 30, borderRadius: '50%', background: c, outline: me.color === c ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} aria-label={c} />
        ))}
      </div>
      <Row title="Join sound" desc="Everyone hears this when you join a room">
        <select className="in" style={{ width: 'auto' }} value={me.join_sound} onChange={(e) => { updateProfile({ join_sound: e.target.value }); JOIN_SOUNDS[e.target.value]?.play() }}>
          {Object.entries(JOIN_SOUNDS).map(([k, v]) => (
            <option key={k} value={k}>{v.name}</option>
          ))}
        </select>
      </Row>
      <Row title="Birthday" desc="Your gang gets a confetti banner on your day">
        <BirthdayPick value={me.birthday} onChange={(v) => updateProfile({ birthday: v })} />
      </Row>
      <TagsEditor />
      <SocialsEditor />
      <PinsEditor />
      <GamerCardEditor />
      <CardEditor />
      <NowPlayingEditor open={np} onClose={() => setNp(false)} />
    </div>
  )
}

function ImagesEditor() {
  const me = app.use((s) => s.me)!
  const [busy, setBusy] = useState<'' | 'avatar' | 'header'>('')
  const [crop, setCrop] = useState<{ kind: 'avatar' | 'header'; src: string } | null>(null)
  const [bitmoji, setBitmoji] = useState(false)
  const [mapToo, setMapToo] = useState(true)
  const fromBitmoji = useRef(false)
  // pick a file, then crop + position it before uploading
  const pick = (kind: 'avatar' | 'header', f?: File | null) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast('Pick an image', '🖼️')
    setCrop({ kind, src: URL.createObjectURL(f) })
  }
  const save = async (kind: 'avatar' | 'header', blob: Blob) => {
    setBusy(kind)
    try {
      const url = await uploadImage(me.id, kind, blob)
      await updateProfile(kind === 'avatar' ? { avatar_url: url } : { header_url: url })
      if (kind === 'avatar' && fromBitmoji.current && mapToo) {
        const { defaultAvatar } = await import('../lib/mapavatar')
        await updateProfile({ map_avatar: { ...(me.map_avatar || defaultAvatar(me.id)), photo: true } })
      }
      toast(kind === 'avatar' ? (fromBitmoji.current ? 'Bitmoji locked in!' : 'New profile picture!') : 'New header!', '📸')
      fromBitmoji.current = false
    } catch (e) {
      toast('Upload failed: ' + (e as Error).message, '⚠️')
    }
    setBusy('')
  }
  const close = () => {
    if (crop?.src.startsWith('blob:')) URL.revokeObjectURL(crop.src)
    setCrop(null)
  }
  return (
    <div className="imged">
      <label className="imged-header" style={me.header_url ? { backgroundImage: `url(${me.header_url})` } : { background: `linear-gradient(135deg, ${me.color}, var(--accent2))` }}>
        <input type="file" accept="image/*" hidden onChange={(e) => (pick('header', e.target.files?.[0]), (e.target.value = ''))} />
        <span className="chip">{busy === 'header' ? 'Uploading…' : <><Ico e="🖼" /> Change header</>}</span>
      </label>
      <div className="row" style={{ marginTop: -34, paddingLeft: 14, alignItems: 'flex-end' }}>
        <label style={{ cursor: 'pointer', position: 'relative' }}>
          <input type="file" accept="image/*" hidden onChange={(e) => (pick('avatar', e.target.files?.[0]), (e.target.value = ''))} />
          <Avatar emoji={me.avatar} color={me.color} size={76} url={me.avatar_url} flair={me.flair} />
          <span className="imged-cam">{busy === 'avatar' ? <Ico e="⏳" /> : <Ico e="📷" />}</span>
        </label>
        <div className="row wrap" style={{ gap: 6, marginTop: 42 }}>
          {me.avatar_url && <button className="chip" onClick={() => setCrop({ kind: 'avatar', src: me.avatar_url! })}><Ico e="✂️" /> Adjust picture</button>}
          {me.header_url && <button className="chip" onClick={() => setCrop({ kind: 'header', src: me.header_url! })}><Ico e="✂️" /> Adjust header</button>}
          <button className="chip" onClick={() => setBitmoji(true)}><Ico e="🙂" /> Use my Bitmoji</button>
          {me.avatar_url && <button className="chip" onClick={() => updateProfile({ avatar_url: null })}>Use emoji instead</button>}
          {me.header_url && <button className="chip" onClick={() => updateProfile({ header_url: null })}>Remove header</button>}
        </div>
      </div>
      {crop && <Suspense fallback={null}><ImageCropper src={crop.src} kind={crop.kind} onDone={(b) => save(crop.kind, b)} onClose={close} /></Suspense>}
      <Sheet open={bitmoji} onClose={() => setBitmoji(false)} title="Use your Bitmoji" portal>
        <div className="bitmoji-steps">
          <div className="bitmoji-step">
            <i>1</i>
            <div className="grow">
              <b>Make or fix up your Bitmoji</b>
              <div className="small sub">Bitmoji lives in Snapchat now. Open it on bitmoji.com or in Snapchat and get the fit right.</div>
              <a className="btn sm" style={{ marginTop: 6 }} href="https://www.bitmoji.com/" target="_blank" rel="noopener noreferrer"><Ico e="↗" /> Open Bitmoji</a>
            </div>
          </div>
          <div className="bitmoji-step">
            <i>2</i>
            <div className="grow">
              <b>Save it as a picture</b>
              <div className="small sub">Save or share your Bitmoji as an image (a screenshot works too). Snapchat doesn't let apps grab it for you, so this part is on you.</div>
            </div>
          </div>
          <div className="bitmoji-step">
            <i>3</i>
            <div className="grow">
              <b>Drop it here</b>
              <div className="small sub">You can crop it next. It becomes your profile picture{mapToo ? ' and your pin on the gang map' : ''}.</div>
              <label className="row" style={{ gap: 8, margin: '8px 0' }}>
                <input type="checkbox" checked={mapToo} onChange={(e) => setMapToo(e.target.checked)} />
                <span className="small">Show it on the gang map too</span>
              </label>
              <label className="btn primary sm">
                <input type="file" accept="image/*" hidden onChange={(e) => { fromBitmoji.current = true; setBitmoji(false); pick('avatar', e.target.files?.[0]); e.target.value = '' }} />
                <Ico e="📤" /> Upload my Bitmoji
              </label>
            </div>
          </div>
        </div>
      </Sheet>
    </div>
  )
}

function AboutEditor() {
  const me = app.use((s) => s.me)!
  const [about, setAbout] = useState(me.about || '')
  const [pron, setPron] = useState(me.pronouns || '')
  return (
    <>
      <label className="small sub">Lore</label>
      <textarea className="in" rows={3} maxLength={300} placeholder="What are you into? What are you working on?" value={about} onChange={(e) => setAbout(e.target.value)} />
      <div className="row">
        <input className="in grow" placeholder="Pronouns (optional)" maxLength={20} value={pron} onChange={(e) => setPron(e.target.value)} />
        <button className="btn" onClick={() => updateProfile({ about: about.trim(), pronouns: pron.trim() }).then(() => toast('Bet, saved.', '✅'))}>Save lore</button>
      </div>
      <div className="tiny sub right">{about.length}/300</div>
    </>
  )
}

function TagsEditor() {
  const me = app.use((s) => s.me)!
  const [tags, setTags] = useState<Record<string, string>>(me.gamertags || {})
  // the server can change these (verified names), so follow it but keep rows still being typed
  useEffect(() => { setTags((t) => ({ ...Object.fromEntries(Object.entries(t).filter(([, v]) => !v.trim())), ...(me.gamertags || {}) })) }, [JSON.stringify(me.gamertags)])
  const [adding, setAdding] = useState(false)
  const used = TAG_PLATFORMS.filter((p) => p.id in tags)
  const unused = TAG_PLATFORMS.filter((p) => !(p.id in tags))
  const save = (t: Record<string, string>) => {
    const clean = Object.fromEntries(Object.entries(t).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim().slice(0, 40)]))
    updateProfile({ gamertags: clean })
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      <h3 style={{ margin: '10px 0 0' }}><Ico e="🎮" /> Gamertags</h3>
      {used.map((p) => (
        <div key={p.id} className="row" style={{ gap: 8 }}>
          <span className="tagicon" style={{ background: p.color }}>
            {p.slug ? <img src={iconUrl(p.slug)} alt="" width={16} height={16} /> : <Ico e={p.emoji} />}
          </span>
          <input className="in grow" placeholder={p.placeholder} value={tags[p.id] || ''} maxLength={40} readOnly={isProven(me.verified?.[p.id])} onChange={(e) => setTags({ ...tags, [p.id]: e.target.value })} onBlur={() => save(tags)} aria-label={p.name} />
          <VerifyButton platform={p.id} name={tags[p.id] || ''} />
          <button
            className="iconbtn sm"
            aria-label={'Remove ' + p.name}
            onClick={() => {
              const t = { ...tags }
              delete t[p.id]
              setTags(t)
              save(t)
            }}
          >
            ✕
          </button>
        </div>
      ))}
      {adding ? (
        <div className="row wrap" style={{ gap: 6 }}>
          {unused.map((p) => (
            <button
              key={p.id}
              className="chip"
              onClick={() => {
                setTags({ ...tags, [p.id]: '' })
                setAdding(false)
              }}
            >
              {p.slug ? <img src={iconUrl(p.slug)} alt="" width={14} height={14} style={{ background: p.color, borderRadius: 4, padding: 1, verticalAlign: -2 }} /> : <Ico e={p.emoji} />} {p.name}
            </button>
          ))}
        </div>
      ) : (
        unused.length > 0 && <button className="btn sm" onClick={() => setAdding(true)}><Ico e="➕" /> Add a platform</button>
      )}
      <Row title="Show gamertags to everyone" desc="Off = only your gang can see them">
        <Toggle on={me.tags_public} onChange={(v) => updateProfile({ tags_public: v })} />
      </Row>
    </div>
  )
}

function PinsEditor() {
  const me = app.use((s) => s.me)!
  const pins = me.pins || []
  const [url, setUrl] = useState('')
  const add = async () => {
    const u = url.trim().replace(/^http:/, 'https:')
    if (!parseEmbed(u)) return toast("Can't preview that one. Paste a link to a video, song or post.", '🔗')
    if (pins.includes(u)) return toast('Already pinned', '📌')
    await updateProfile({ pins: [...pins, u] })
    setUrl('')
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      <h3 style={{ margin: '10px 0 0' }}><Ico e="📌" /> Pinned videos, music & posts</h3>
      <div className="tiny sub">Up to 4 show on your profile. Works with YouTube, TikTok, Twitch, Spotify, SoundCloud, BandLab, Instagram, Facebook and more. Public posts only.</div>
      {pins.map((u) => (
        <div key={u} className="row" style={{ gap: 8 }}>
          <div className="grow" style={{ minWidth: 0 }}><Embed url={u} /></div>
          <button className="btn sm ghost" onClick={() => updateProfile({ pins: pins.filter((x) => x !== u) })}>Unpin</button>
        </div>
      ))}
      {pins.length < 4 && <div className="row">
        <input className="in grow" type="url" inputMode="url" placeholder="Paste a link" aria-label="Link to pin" maxLength={300} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn primary" disabled={!url.trim()} onClick={add}>Pin it</button>
      </div>}
    </div>
  )
}

function SocialsEditor() {
  const me = app.use((s) => s.me)!
  const [list, setList] = useState<{ id: string; handle: string }[]>(me.socials || [])
  useEffect(() => { setList((l) => [...(me.socials || []), ...l.filter((x) => !x.handle.trim() && !me.socials?.some((y) => y.id === x.id))]) }, [JSON.stringify(me.socials)])
  const save = (l: typeof list) => updateProfile({ socials: l.filter((x) => x.handle.trim()).map((x) => ({ id: x.id, handle: x.handle.trim().slice(0, 120) })).slice(0, 10) })
  return (
    <div className="col" style={{ gap: 8 }}>
      <h3 style={{ margin: '10px 0 0' }}><Ico e="🔗" /> Socials & websites</h3>
      {list.map((x, i) => {
        const so = SOCIALS.find((y) => y.id === x.id)!
        return (
          <div key={i} className="row" style={{ gap: 8 }}>
            <span className="tagicon" style={{ background: so.color }}>{so.slug ? <img src={iconUrl(so.slug)} alt="" width={16} height={16} /> : <Ico e="🌐" />}</span>
            <input
              className="in grow"
              placeholder={so.id === 'website' ? 'yoursite.com' : '@handle'}
              value={x.handle}
              readOnly={isProven(me.verified?.[x.id])}
              maxLength={120}
              aria-label={so.name}
              onChange={(e) => setList(list.map((y, j) => (j === i ? { ...y, handle: e.target.value } : y)))}
              onBlur={() => save(list)}
            />
            <VerifyButton platform={x.id} name={x.handle} />
            <button
              className="iconbtn sm"
              aria-label={'Remove ' + so.name}
              onClick={() => {
                const l = list.filter((_, j) => j !== i)
                setList(l)
                save(l)
              }}
            >
              ✕
            </button>
          </div>
        )
      })}
      {list.length < 10 && (
        <div className="row wrap" style={{ gap: 6 }}>
          {SOCIALS.map((so) => (
            <button key={so.id} className="chip" onClick={() => setList([...list, { id: so.id, handle: '' }])} title={'Add ' + so.name}>
              {so.slug ? <img src={iconUrl(so.slug)} alt="" width={14} height={14} style={{ background: so.color, borderRadius: 4, padding: 1, verticalAlign: -2 }} /> : <Ico e="🌐" />} {so.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function GamerCardEditor() {
  const me = app.use((s) => s.me)!
  const [text, setText] = useState('')
  const [label, setLabel] = useState('PSN')
  const cards = gamerCards(me)
  const parsed = parseGamerCard(text)
  const dupe = parsed && cards.some((c) => c.id === parsed.id)
  async function saveList(list: GamerCard[], msg: string, icon: string) {
    await updateProfile({ gamercards: list.length ? list : null, gamercard: null })
    await refreshMe()
    toast(msg, icon)
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      <h3 style={{ margin: '10px 0 0' }}><Ico e="🎮" /> Gamer cards</h3>
      <div className="tiny sub">Your ZeeT gamer card is made from your level, badges, gaming time, what you're playing, your gamertags and socials. People swipe up on your profile card to see it.</div>
      <div className="card small col gc-boost" style={{ gap: 10 }}>
        <b>Level up your card</b>
        <div className="col" style={{ gap: 6 }}>
          <div><b>Connect Discord</b> and your card shows what you're playing (PC, Xbox, PlayStation), your music and when you go live, even with ZeeT closed.</div>
          <ConnectDiscord compact />
        </div>
        <div className="col" style={{ gap: 6 }}>
          <div><b>Add your Exophase card</b> and people can see your trophies, achievements and game stats.</div>
          <button className="btn sm" onClick={() => document.getElementById('exophase-cards')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Add Exophase</button>
        </div>
      </div>
      <label className="row" style={{ gap: 10, alignItems: 'center' }}>
        <input type="checkbox" checked={me.zcard !== false} onChange={async (e) => { await updateProfile({ zcard: e.target.checked }); await refreshMe() }} />
        <span>Show my ZeeT gamer card</span>
      </label>
      <ZeetCard p={me} canSave live />
      <h3 id="exophase-cards" style={{ margin: '14px 0 0', fontSize: 15 }}>Exophase cards ({cards.length}/{MAX_CARDS})</h3>
      <div className="tiny sub">
        Got trophies and achievements on Exophase? Add up to {MAX_CARDS} of their cards, like one for PSN, Xbox and Google Play. On exophase.com open your profile, then Gamercard, and copy any of the codes. Exophase decides what's on each card.
      </div>
      {cards.map((g, i) => (
        <div key={g.id + i} className="col" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <select className="in" style={{ flex: 1 }} aria-label={`Platform for card ${i + 1}`} value={g.label || ''} onChange={(e) => saveList(cards.map((c, j) => (j === i ? { ...c, label: e.target.value } : c)), 'Label saved', '🏷️')}>
              <option value="">No label</option>
              {CARD_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <button className="iconbtn" aria-label="Move up" disabled={i === 0} onClick={() => { const l = [...cards]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; saveList(l, 'Moved', '↕️') }}><Ico e="⬆" /></button>
            <button className="btn small" aria-label={`Remove card ${i + 1}`} onClick={() => saveList(cards.filter((_, j) => j !== i), 'Gamer card removed', '🗑️')}>Remove</button>
          </div>
          <img className="gamercard-img" src={gamerCardImg(g)} alt={`Exophase gamer card${g.label ? ' for ' + g.label : ''}`} referrerPolicy="no-referrer" />
        </div>
      ))}
      {cards.length < MAX_CARDS && (
        <>
          <textarea className="in" rows={2} aria-label="Paste your Exophase gamercard code" placeholder="Paste your Exophase gamercard code" value={text} onChange={(e) => setText(e.target.value.slice(0, 600))} />
          {text.trim() && !parsed && <div className="tiny" style={{ color: 'var(--danger)' }}>That doesn't look like an Exophase gamercard code. It should have card.exophase.com in it.</div>}
          {dupe && <div className="tiny" style={{ color: 'var(--danger)' }}>You already added that card.</div>}
          {parsed && !dupe && (
            <div className="col" style={{ gap: 6 }}>
              <img className="gamercard-img" src={gamerCardImg(parsed)} alt="Preview of the gamer card" referrerPolicy="no-referrer" />
              {!parsed.user && <div className="tiny sub">No profile link in that code, so tapping the card opens Exophase's home page. Paste the HTML or forum code to link your profile.</div>}
              <div className="row" style={{ gap: 6 }}>
                <select className="in" style={{ flex: 1 }} aria-label="Which platform is this card" value={label} onChange={(e) => setLabel(e.target.value)}>
                  <option value="">No label</option>
                  {CARD_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <button className="btn primary" onClick={async () => { await saveList([...cards, { ...parsed, label }], 'Bet, card added to your profile', '🎮'); setText('') }}>Add to my profile</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function CardEditor() {
  const me = app.use((s) => s.me)!
  const lvl = levelFor(me.xp)
  const creator = (me.roles || []).includes('creator')
  const earned = BADGES.filter((b) => b.has(me))
  const show = me.showcase || []
  const [holoOpen, setHoloOpen] = useState(false)
  return (
    <div className="col" style={{ gap: 8 }}>
      <h3 style={{ margin: '10px 0 0' }}><Ico e="🪪" /> Profile card</h3>
      <button className="btn" onClick={() => setHoloOpen(true)}><Ico e="🃏" /> Edit my holo card live</button>
      {holoOpen && <HoloEditor open onClose={() => setHoloOpen(false)} />}
      <div className="row wrap" style={{ gap: 6 }}>
        {CARD_STYLES.map((c) => {
          const locked = !creator && (c.level || 0) > lvl
          return (
            <button key={c.id} className={'chip' + (me.card_style === c.id ? ' on' : '')} disabled={locked} onClick={() => updateProfile({ card_style: c.id })}>
              {c.name} {locked && <><Ico e="🔒" /> {c.level}</>}
            </button>
          )
        })}
      </div>
      <CardColors />
      <div className="small sub">Showcase up to 3 badges on your card</div>
      <div className="row wrap" style={{ gap: 6 }}>
        {earned.map((b) => {
          const on = show.includes(b.id)
          return (
            <button
              key={b.id}
              className={'chip' + (on ? ' on' : '')}
              title={b.desc}
              onClick={() => updateProfile({ showcase: on ? show.filter((x) => x !== b.id) : [...show, b.id].slice(-3) })}
            >
              {b.icon} {b.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function LookSec() {
  const s = settings.use()
  const xp = app.use((a) => a.me?.xp || 0)
  const creator = app.use((a) => (a.me?.roles || []).includes('creator'))
  const lvl = levelFor(xp)
  return (
    <div className="col">
      <h3>Color theme</h3>
      <div className="grid3">
        {PALETTES.map((p) => {
          const locked = !creator && (p.level || 0) > lvl
          return (
            <motion.button
              key={p.id}
              whileTap={{ scale: 0.94 }}
              disabled={locked}
              onClick={() => { settings.set({ palette: p.id }); sfx('tick') }}
              style={{ borderRadius: 16, padding: 10, background: p.bg, border: `2px solid ${s.palette === p.id ? p.accent : 'transparent'}`, color: p.text, textAlign: 'left', opacity: locked ? 0.5 : 1 }}
            >
              <div style={{ height: 34, borderRadius: 10, background: `linear-gradient(135deg, ${p.accent}, ${p.accent2})` }} />
              <div className="small" style={{ marginTop: 6, fontWeight: 700 }}>{p.name}</div>
              {locked && <div className="tiny"><Ico e="🔒" /> Level {p.level}</div>}
            </motion.button>
          )
        })}
      </div>
      <h3 style={{ marginTop: 10 }}>My own colors</h3>
      <Row title="App colors" desc="Pick your own two accent colors for buttons, glows and gradients across the app">
        <div className="colorpair">
          <input type="color" aria-label="First accent color" value={s.accentCustom?.[0] || '#b026ff'} onChange={(e) => settings.set({ accentCustom: [e.target.value, s.accentCustom?.[1] || '#ff2bd6'] })} />
          <input type="color" aria-label="Second accent color" value={s.accentCustom?.[1] || '#ff2bd6'} onChange={(e) => settings.set({ accentCustom: [s.accentCustom?.[0] || '#b026ff', e.target.value] })} />
          {(s.accentCustom?.[0] || s.accentCustom?.[1]) && <button className="chip" onClick={() => settings.set({ accentCustom: ['', ''] })}>Use palette</button>}
        </div>
      </Row>
      <div className="small" style={{ marginTop: 8 }}><b>Home card</b> <span className="sub">· the big "Good evening" card with your aura and avatar</span></div>
      <div className="heropick">
        {HERO_STYLES.map((h) => (
          <button key={h.id} className={(s.heroStyle || 'theme') === h.id ? 'on' : ''} style={{ background: h.g }} onClick={() => settings.set({ heroStyle: h.id })}>{h.name}</button>
        ))}
        <button className={s.heroStyle === 'custom' ? 'on' : ''} style={{ background: `linear-gradient(135deg, ${s.heroCustom?.[0] || '#b026ff'}, ${s.heroCustom?.[1] || '#ff2bd6'})` }} onClick={() => settings.set({ heroStyle: 'custom' })}>Custom</button>
      </div>
      {s.heroStyle === 'custom' && (
        <Row title="Custom home card" desc="Two colors, blended corner to corner">
          <div className="colorpair">
            <input type="color" aria-label="Home card first color" value={s.heroCustom?.[0] || '#b026ff'} onChange={(e) => settings.set({ heroCustom: [e.target.value, s.heroCustom?.[1] || '#ff2bd6'] })} />
            <input type="color" aria-label="Home card second color" value={s.heroCustom?.[1] || '#ff2bd6'} onChange={(e) => settings.set({ heroCustom: [s.heroCustom?.[0] || '#b026ff', e.target.value] })} />
          </div>
        </Row>
      )}
      <div className="small" style={{ marginTop: 8 }}><b>Card effect</b> <span className="sub">· something moving on your home card, only you see it</span></div>
      <HeroFxPicker />
      <Row title="Moving home card" desc="The home card's colors slowly drift">
        <Toggle on={s.heroFlow !== false} onChange={(v) => settings.set({ heroFlow: v })} />
      </Row>
      <Row title="Particle color" desc="The connected dots over the background">
        <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
          {PARTICLE_COLORS.map((c) => (
            <button
              key={c || 'theme'}
              className={'swatch' + ((s.particleColor || '') === c ? ' on' : '')}
              style={{ background: c === '' ? 'var(--grad)' : c === 'rainbow' ? 'conic-gradient(#f43f5e,#facc15,#22c55e,#06b6d4,#8b5cf6,#f43f5e)' : c }}
              aria-label={c === '' ? 'Particles: match my theme' : c === 'rainbow' ? 'Particles: rainbow' : 'Particles ' + c}
              title={c === '' ? 'Match my theme' : c === 'rainbow' ? 'Rainbow' : c}
              onClick={() => settings.set({ particleColor: c })}
            />
          ))}
          <input type="color" className="swatch-pick" aria-label="Pick any particle color" value={/^#/.test(s.particleColor || '') ? s.particleColor : '#ffffff'} onChange={(e) => settings.set({ particleColor: e.target.value })} />
        </div>
      </Row>
      <h3 style={{ marginTop: 10 }}>Style</h3>
      <div className="row wrap">
        {STYLES.map((x) => (
          <button key={x.id} className={'chip' + (s.style === x.id ? ' on' : '')} onClick={() => settings.set({ style: x.id })} title={x.desc}>
            {x.name}
          </button>
        ))}
      </div>
      <Row title="Glow background" desc="The slow purple and pink glow behind the app. Animated headers for your profile (Lava blobs, Starfield, Waves, Synth grid, Bubbles and more) are in the Swag shop under Headers">
        <Toggle on={s.background !== 'none'} onChange={(v) => settings.set({ background: v ? 'blobs' : 'none' })} />
      </Row>
      <Row title="Dock highlight" desc="The color the open page lights up with in the dock">
        <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
          {['', '#b44dff', '#ff4dd8', '#31d8ff', '#7dff3a', '#ffc531', '#ff7a2f', '#ff4d6d', '#ffffff'].map((c) => (
            <button
              key={c || 'theme'}
              className={'swatch' + ((s.dockColor || '') === c ? ' on' : '')}
              style={{ background: c || 'var(--grad)' }}
              aria-label={c ? 'Dock color ' + c : 'Dock color: match my theme'}
              title={c ? c : 'Match my theme'}
              onClick={() => settings.set({ dockColor: c })}
            />
          ))}
        </div>
      </Row>
      <Row title="Particle network" desc="Connected dots drawn over your background that follow your finger or mouse">
        <Toggle on={s.particles !== false} onChange={(v) => settings.set({ particles: v })} />
      </Row>
      <Row title="Room mode themes" desc="Study, workout, gaming and chill rooms each get their own colors and background">
        <Toggle on={s.modeThemes} onChange={(v) => settings.set({ modeThemes: v })} />
      </Row>
      <Row title="Animations" desc="Turn off for a calmer, faster app">
        <Toggle on={s.animations} onChange={(v) => settings.set({ animations: v })} />
      </Row>
      <Row title="Sounds" desc="Join sounds, message pings, aura and robot sounds, soundboard">
        <Toggle on={s.sounds} onChange={(v) => settings.set({ sounds: v })} />
      </Row>
      <Row title="Compact mode" desc="Tighter spacing so more fits on screen">
        <Toggle on={s.compact} onChange={(v) => settings.set({ compact: v })} />
      </Row>
      <Row title="Open ZeeT on">
        <select className="in" style={{ width: 'auto' }} value={s.landingTab} onChange={(e) => settings.set({ landingTab: e.target.value })}>
          <option value="home">Home</option>
          <option value="rooms">Rooms</option>
          <option value="chats">Chats</option>
          <option value="board">Board</option>
          <option value="friends">Gang</option>
          <option value="progress">Grind</option>
        </select>
      </Row>
      <Row title="Sort my rooms">
        <select className="in" style={{ width: 'auto' }} value={s.roomSort} onChange={(e) => settings.set({ roomSort: e.target.value as never })}>
          <option value="pinned">Pinned first, then A–Z</option>
          <option value="name">A–Z</option>
          <option value="mode">By mode</option>
        </select>
      </Row>
      <Row title="XP pop-ups" desc="Show how much XP you earned after a session">
        <Toggle on={s.xpToasts} onChange={(v) => settings.set({ xpToasts: v })} />
      </Row>
      <Row title="Levels on video tiles"><Toggle on={s.showLevelsOnTiles} onChange={(v) => settings.set({ showLevelsOnTiles: v })} /></Row>
      <Row title="Holo shine" desc="The rainbow foil on profile cards. Turn it off if it's distracting">
        <Toggle on={s.holoShine !== false} onChange={(v) => settings.set({ holoShine: v })} />
      </Row>
      <Row title="Tap sound" desc="The soft click when you tap a button. Still hear a click with this off? That's your phone's own Touch sounds setting">
        <Toggle on={s.sounds && s.tapSounds !== false} onChange={(v) => settings.set(v ? { tapSounds: true, sounds: true } : { tapSounds: false })} />
      </Row>
      <Row title="Tap effects" desc="A little burst wherever you tap (not when you swipe or scroll)">
        <Toggle on={s.clickSparks !== false} onChange={(v) => settings.set({ clickSparks: v })} />
      </Row>
      {s.clickSparks !== false && (
        <div className="row wrap" role="radiogroup" aria-label="Tap effect look" style={{ gap: 6 }}>
          {([['mix', 'Mix it up'], ...Object.entries(TAP_LOOKS).map(([k, v]) => [k, v.name])] as [string, string][]).map(([k, n]) => (
            <button key={k} role="radio" aria-checked={(s.tapStyle || 'mix') === k} className={'chip small' + ((s.tapStyle || 'mix') === k ? ' on' : '')} onClick={() => settings.set({ tapStyle: k as never })}>{n}</button>
          ))}
        </div>
      )}
      <Row title="Bug button" desc="Hold the help button in the dock (or use help mode) to report a problem. Also in Support">
        <Toggle on={s.showBug !== false} onChange={(v) => settings.set({ showBug: v })} />
      </Row>
      <Row title="Help button" desc="The ? at the end of the dock: tap it, then tap anything to see what it does. Hold it for more">
        <Toggle on={s.showHelp !== false} onChange={(v) => settings.set({ showHelp: v })} />
      </Row>
      <Row title="ZeeT Bot helper" desc="His head pops up in the corner with tips. Tap him any time for help">
        <Toggle on={s.buddy !== false} onChange={(v) => settings.set({ buddy: v })} />
      </Row>
      <button className="btn" onClick={() => { const all = ['confetti', 'sparkles', 'coins', 'hearts', 'fireworks', 'streamers'] as const; confetti({ style: all[Math.floor(Math.random() * all.length)] }) }}><Ico e="🎉" /> Test an effect</button>
    </div>
  )
}

function AVSec() {
  const s = settings.use()
  const [devs, setDevs] = useState<{ cams: MediaDeviceInfo[]; mics: MediaDeviceInfo[]; speakers: MediaDeviceInfo[] }>({ cams: [], mics: [], speakers: [] })
  const [testing, setTesting] = useState(false)
  const [lvl, setLvl] = useState(0)
  const vid = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    listDevices().then(setDevs)
  }, [testing])
  useEffect(() => {
    if (!testing) return
    let stream: MediaStream | null = null
    let t = 0
    let meter: ReturnType<typeof levelMeter> | null = null
    ;(async () => {
      try {
        const cam = await getCam()
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: s.micId ? { ideal: s.micId } : undefined, noiseSuppression: s.noiseSuppression } })
        stream = new MediaStream([cam, ...mic.getAudioTracks()])
        if (vid.current) vid.current.srcObject = new MediaStream([cam])
        meter = levelMeter(stream)
        t = window.setInterval(() => setLvl(meter!.read()), 100)
        listDevices().then(setDevs)
      } catch {
        toast('Camera or mic blocked. Allow them in your browser settings.', '🎥')
        setTesting(false)
      }
    })()
    return () => {
      clearInterval(t)
      meter?.stop()
      stream?.getTracks().forEach((x) => x.stop())
    }
  }, [testing, s.camId, s.micId, s.videoQuality, s.noiseSuppression])
  const pick = (list: MediaDeviceInfo[], val: string, key: 'camId' | 'micId' | 'speakerId', label: string) => (
    <Row title={label}>
      <select className="in" style={{ width: 170 }} value={val} onChange={(e) => settings.set({ [key]: e.target.value } as never)}>
        <option value="">Default</option>
        {list.map((d, i) => (
          <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>
        ))}
      </select>
    </Row>
  )
  return (
    <div className="col">
      {testing ? (
        <div className="col">
          <video ref={vid} autoPlay muted playsInline style={{ width: '100%', borderRadius: 16, background: '#000', transform: s.mirrorSelf ? 'scaleX(-1)' : undefined }} />
          <div className="xpbar" style={{ background: 'var(--soft)', height: 10 }}>
            <div style={{ width: Math.min(100, lvl * 400) + '%', background: 'var(--grad)', transition: 'width .1s' }} />
          </div>
          <div className="tiny sub">Talk to see your mic level</div>
          <button className="btn" onClick={() => setTesting(false)}>Stop test</button>
        </div>
      ) : (
        <button className="btn primary" onClick={() => setTesting(true)}><Ico e="🎥" /> Test camera & mic</button>
      )}
      <NetCheck />
      {pick(devs.cams, s.camId, 'camId', 'Camera')}
      {pick(devs.mics, s.micId, 'micId', 'Microphone')}
      {devs.speakers.length > 0 && pick(devs.speakers, s.speakerId, 'speakerId', 'Speaker')}
      <Row title="Video quality">
        <select className="in" style={{ width: 'auto' }} value={s.videoQuality} onChange={(e) => settings.set({ videoQuality: e.target.value as never })}>
          <option value="low">Low 360p (saves data)</option>
          <option value="medium">HD 720p</option>
          <option value="high">Full HD 1080p</option>
        </select>
      </Row>
      <Row title="Video on the relay" desc="When phones can't connect directly, calls go through a relay that has a monthly data limit">
        <select className="in" style={{ width: 'auto' }} value={s.relayQuality} onChange={(e) => settings.set({ relayQuality: e.target.value as never })}>
          <option value="low">Low (saves the most)</option>
          <option value="medium">Medium</option>
          <option value="same">Same as above</option>
        </select>
      </Row>
      <RelayUse />
      <Row title="Background" desc="Blur or replace what's behind you">
        <select className="in" style={{ width: 'auto' }} value={s.bgEffect} onChange={(e) => settings.set({ bgEffect: e.target.value as never })}>
          <option value="none">None</option>
          <option value="blur">Blur</option>
          <option value="strong-blur">Strong blur</option>
          <option value="color">Solid color</option>
        </select>
      </Row>
      {s.bgEffect === 'color' && (
        <Row title="Background color">
          <input type="color" value={s.bgColor} onChange={(e) => settings.set({ bgColor: e.target.value })} />
        </Row>
      )}
      <Row title="Voice changer" desc="Fun for gaming nights">
        <select className="in" style={{ width: 'auto' }} value={s.voiceFx} onChange={(e) => settings.set({ voiceFx: e.target.value as never })}>
          <option value="none">Normal</option>
          <option value="robot">Robot</option>
          <option value="alien">Alien</option>
          <option value="radio">Radio</option>
          <option value="cave">Cave echo</option>
        </select>
      </Row>
      <Row title="Noise suppression" desc="Filters out fans, typing and background noise"><Toggle on={s.noiseSuppression} onChange={(v) => settings.set({ noiseSuppression: v })} /></Row>
      <Row title="Echo cancellation"><Toggle on={s.echoCancellation} onChange={(v) => settings.set({ echoCancellation: v })} /></Row>
      <Row title="Auto volume"><Toggle on={s.autoGain} onChange={(v) => settings.set({ autoGain: v })} /></Row>
      <Row title="Mirror my video"><Toggle on={s.mirrorSelf} onChange={(v) => settings.set({ mirrorSelf: v })} /></Row>
      <Row title="Join with mic off"><Toggle on={s.joinMuted} onChange={(v) => settings.set({ joinMuted: v })} /></Row>
      <Row title="Join with camera off"><Toggle on={s.joinCamOff} onChange={(v) => settings.set({ joinCamOff: v })} /></Row>
      <Row title="Push to talk" desc="Hold Space (or the mic button) to talk"><Toggle on={s.pushToTalk} onChange={(v) => settings.set({ pushToTalk: v })} /></Row>
    </div>
  )
}

function PushRow() {
  const set = settings.use()
  const [busy, setBusy] = useState(false)
  if (!pushSupported())
    return <div className="tiny sub"><Ico e="📵" /> Phone notifications aren't available in this browser. On iPhone, add ZeeT to your Home Screen, then open it from there.</div>
  return (
    <Row title={<><Ico e="📲" /> Phone notifications</>} desc="Get DMs and calls on this device even when ZeeT is closed. Message text is never sent, just who it's from.">
      <Toggle
        on={set.pushOn}
        onChange={async (v) => {
          if (busy) return
          setBusy(true)
          try {
            if (v) {
              await enablePush()
              toast('Phone notifications on', '📲')
            } else await disablePush()
          } catch (e: any) {
            toast(e.message, '⚠️')
          }
          setBusy(false)
        }}
      />
    </Row>
  )
}

function AlertsSec() {
  const a = alerts.use()
  const s = app.use()
  const set = settings.use()
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
  return (
    <div className="col">
      <p className="small sub">Pick people and groups. ZeeT pings you when they come online or a room opens.</p>
      {perm !== 'granted' && typeof Notification !== 'undefined' && (
        <button className="btn primary" onClick={() => Notification.requestPermission().then(setPerm)}>Allow notifications</button>
      )}
      <Row title="Gang & room alerts"><Toggle on={set.notifyFriends} onChange={(v) => settings.set({ notifyFriends: v })} /></Row>
      <PushRow />
      <Row title="Message alerts" desc="DMs and gang requests"><Toggle on={set.notifyDMs} onChange={(v) => { settings.set({ notifyDMs: v }); syncPush() }} /></Row>
      <Row title="Room chat alerts" desc="New messages in your rooms. Mute one room with Alerts from this room in that room's settings"><Toggle on={set.notifyRooms} onChange={(v) => { settings.set({ notifyRooms: v }); syncPush() }} /></Row>
      <Row title="Call alerts" desc="When someone in your gang rings you into a room"><Toggle on={set.notifyCalls} onChange={(v) => { settings.set({ notifyCalls: v }); syncPush() }} /></Row>
      <Row title="Event reminders"><Toggle on={set.notifyEvents} onChange={(v) => { settings.set({ notifyEvents: v }); syncPush() }} /></Row>
      <h3>People</h3>
      {s.friends.filter((f) => f.status === 'accepted').map((f) => (
        <Row key={f.profile.id} title={`${f.profile.avatar} ${f.profile.display_name}`}>
          <Toggle on={a.people.includes(f.profile.id)} onChange={() => toggleAlert('people', f.profile.id)} />
        </Row>
      ))}
      <h3>Rooms</h3>
      {s.rooms.map((r) => (
        <Row key={r.id} title={`${r.emoji} ${r.name}`} desc="Alert when someone opens it">
          <Toggle on={a.rooms.includes(r.id)} onChange={() => toggleAlert('rooms', r.id)} />
        </Row>
      ))}
      <h3>Quiet hours</h3>
      <div className="row">
        <input className="in" type="time" value={a.quietStart} onChange={(e) => alerts.set({ quietStart: e.target.value })} />
        <span>to</span>
        <input className="in" type="time" value={a.quietEnd} onChange={(e) => alerts.set({ quietEnd: e.target.value })} />
      </div>
      <p className="tiny sub">Alerts arrive while ZeeT is open (or in the background on desktop).</p>
    </div>
  )
}

function PrivacySec() {
  const me = app.use((s) => s.me)!
  const s = app.use()
  const set = settings.use()
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [has, setHas] = useState(hasPasscode())
  const [after, setAfter] = useState(lockAfterMinutes())
  const [blocked, setBlocked] = useState<Profile[]>([])
  useEffect(() => {
    if (s.blocked.length) sb.from('zt_profiles').select('*').in('id', s.blocked).then(({ data }) => setBlocked((data as Profile[]) || []))
    else setBlocked([])
  }, [s.blocked])
  return (
    <div className="col">
      <h3><Ico e="🔢" /> Passcode on this device</h3>
      <p className="tiny sub">Asks for a code when ZeeT opens. Stored only on this device.</p>
      {has ? (
        <>
          <Row title="Lock after" desc="How long ZeeT can be in the background before it locks">
            <select className="in" style={{ width: 'auto' }} value={after} onChange={(e) => { setAfter(+e.target.value); setLockAfterMinutes(+e.target.value) }}>
              <option value={0}>Immediately</option>
              <option value={1}>1 minute</option>
              <option value={5}>5 minutes</option>
              <option value={30}>30 minutes</option>
            </select>
          </Row>
          <div className="row">
            <button className="btn" onClick={() => app.set({ locked: true })}><Ico e="🔒" /> Lock now</button>
            <button className="btn danger" onClick={() => { clearPasscode(); setHas(false); toast('Passcode removed', '🔓') }}>Remove passcode</button>
          </div>
        </>
      ) : (
        <div className="row">
          <input className="in grow code" inputMode="numeric" maxLength={6} placeholder={first ? 'Type it again' : '4–6 digits'} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          <button
            className="btn primary"
            disabled={pin.length < 4}
            onClick={async () => {
              // ask twice so one typo can't lock you out
              if (!first) {
                setFirst(pin)
                setPin('')
                return
              }
              if (pin !== first) {
                setFirst('')
                setPin('')
                return toast("Those didn't match. Start again.", '⚠️')
              }
              await setPasscode(pin)
              setPin('')
              setFirst('')
              setHas(true)
              toast('Passcode set', '🔒')
            }}
          >
            {first ? 'Confirm' : 'Next'}
          </button>
        </div>
      )}
      <div className="sep" />
      <Row title={<><Ico e="👻" /> Ghost mode</>} desc="Look offline to everyone while you use ZeeT">
        <Toggle on={me.ghost} onChange={(v) => updateProfile({ ghost: v })} />
      </Row>
      <Row title={<><Ico e="💬" /> DMs from people in my rooms</>} desc="Let people who share a room with you message you, even if they're not in your gang">
        <Toggle on={me.dm_from_rooms !== false} onChange={(v) => updateProfile({ dm_from_rooms: v })} />
      </Row>
      <Row title={<><Ico e="👀" /> Read receipts</>} desc="Let your gang see “Seen” when you've read their messages">
        <Toggle on={set.readReceipts !== false} onChange={(v) => settings.set({ readReceipts: v })} />
      </Row>
      <Row title={<><Ico e="💨" /> Disappearing messages by default</>}>
        <select className="in" style={{ width: 'auto' }} value={set.disappearingDefault} onChange={(e) => settings.set({ disappearingDefault: +e.target.value })}>
          <option value={0}>Off</option>
          <option value={60}>1 minute</option>
          <option value={3600}>1 hour</option>
          <option value={86400}>1 day</option>
        </select>
      </Row>
      <Row title={<><Ico e="🚨" /> Panic button</>} desc={<>In a call, tap <Ico e="🫣" /> (or press Esc twice) to cut your camera and mic and lock ZeeT instantly</>}>
        <span className="chip"><Ico e="🫣" /></span>
      </Row>
      <h3><Ico e="🚫" /> Blocked</h3>
      {blocked.length === 0 && <div className="small sub">Nobody blocked.</div>}
      {blocked.map((b) => (
        <Row key={b.id} title={`${b.avatar} ${b.display_name}`}>
          <button className="btn sm" onClick={() => unblockUser(b.id)}>Unblock</button>
        </Row>
      ))}
    </div>
  )
}

function DataSec() {
  const s = settings.use()
  const [count, setCount] = useState(0)
  useEffect(() => {
    db.msgs.count().then(setCount)
  }, [])
  return (
    <div className="col">
      <BackupSec />
      <Row title={<><Ico e="☀️" /> Keep screen on</>} desc="Stop your phone going to sleep while ZeeT is open"><Toggle on={s.keepAwake !== false} onChange={(v) => settings.set({ keepAwake: v })} /></Row>
      <Row title="Data saver" desc="Lower video quality and bandwidth"><Toggle on={s.dataSaver} onChange={(v) => settings.set({ dataSaver: v })} /></Row>
      <Row title="Battery saver auto mode" desc="Switch on data saver when your battery drops below 20%"><Toggle on={s.batteryAuto} onChange={(v) => settings.set({ batteryAuto: v })} /></Row>
      <div className="sep" />
      <Row title="Messages on this device" desc="Your chat history lives here. A safety copy is kept on our servers for 90 days (see Privacy)">
        <b>{count}</b>
      </Row>
      <button
        className="btn"
        onClick={async () => {
          const all = await db.msgs.toArray()
          const blob = new Blob([JSON.stringify(all, null, 1)], { type: 'application/json' })
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = `zeet-messages-${new Date().toISOString().slice(0, 10)}.json`
          a.click()
        }}
      >
        <Ico e="💾" /> Export my messages
      </button>
      <div className="tiny sub">Clearing messages and resetting settings are in Danger zone at the bottom of Settings.</div>
    </div>
  )
}

function AccountSec({ onDanger }: { onDanger: () => void }) {
  const me = app.use((s) => s.me)!
  const [uname, setUname] = useState(me.handle)
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState('')
  const u = uname.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20)
  roles.use((s) => s.list)
  const staff = isStaff(me.roles)

  async function run(what: string, fn: () => Promise<void>) {
    setBusy(what)
    try {
      await fn()
    } catch (e: any) {
      toast(e.message || 'We\'re cooked. Try again?', '⚠️')
    }
    setBusy('')
  }
  const saveName = () =>
    run('name', async () => {
      const { error } = await sb.rpc('zt_change_username', { p_username: u })
      if (error) throw error
      await refreshMe()
      toast('Username changed to @' + u, '✅')
    })
  const savePw = () =>
    run('pw', async () => {
      if (pw !== pw2) throw new Error("The two passwords don't match")
      const { error } = await sb.rpc('zt_set_login', { p_username: u, p_password: pw, p_current: me.has_login ? cur : null })
      if (error) throw error
      setCur('')
      setPw('')
      setPw2('')
      await refreshMe()
      toast(me.has_login ? 'Password changed' : 'Password set! You can log in anywhere now', '🔑')
    })
  async function logout() {
    if (!me.has_login && !confirm("You haven't set a password, so you can't log back in to this account. Log out anyway?")) return
    await signOutDevice()
    location.reload()
  }

  return (
    <div className="col">
      <RoleBadges p={me} size={64} />
      {staff && (
        <button className="btn primary" onClick={() => go('admin')}>
          <Ico e="🛠" /> Open the admin page
        </button>
      )}
      <h3 style={{ margin: '6px 0 0' }}>Username</h3>
      <div className="row">
        <input className="in grow" value={uname} onChange={(e) => setUname(e.target.value)} autoCapitalize="none" />
        <button className="btn" disabled={!!busy || u.length < 3 || u === me.handle} onClick={saveName}>
          Change username
        </button>
      </div>
      <div className="tiny sub">@{u || '...'} · your gang adds you with this. Your display name is in Profile.</div>

      <h3 style={{ margin: '10px 0 0' }}>{me.has_login ? 'Change password' : 'Set a password'}</h3>
      {!me.has_login && (
        <div className="card small" style={{ borderColor: 'var(--warn)' }}>
          <Ico e="⚠" /> Right now this account only lives on this device. Set a password so you can log in on your phone, another computer, or after clearing your browser.
        </div>
      )}
      <form className="col" onSubmit={(e) => (e.preventDefault(), savePw())}>
        <input type="text" autoComplete="username" value={u} readOnly hidden />
        {me.has_login && <input className="in" type="password" placeholder="Current password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />}
        <input className="in" type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <input className="in" type="password" placeholder="Type it again" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        <button className="btn primary" disabled={!!busy || pw.length < 8 || !pw2 || (me.has_login && !cur)}>
          {busy === 'pw' ? 'Saving…' : me.has_login ? 'Change password' : 'Set password'}
        </button>
      </form>
      <div className="tiny sub">To log in somewhere else: open ZeeT, tap “I already have an account”, and use @{me.handle} with your password.</div>

      <DataExport />

      <button className="btn danger" style={{ marginTop: 12 }} onClick={logout}>
        Log out
      </button>

      <button className="btn ghost wrapbtn" style={{ color: 'var(--danger)' }} onClick={onDanger}>
        <Ico e="⚠" /> Danger zone: delete account and more →
      </button>
    </div>
  )
}

function DataExport() {
  const [msgs, setMsgs] = useState(true)
  const [busy, setBusy] = useState(false)
  return (
    <div className="col" style={{ gap: 6, marginTop: 10 }}>
      <h3 style={{ margin: 0 }}><Ico e="📦" /> Your data</h3>
      <div className="tiny sub">Download everything ZeeT keeps about you as a file: profile, gang, rooms, aura, badges, stats, tickets and more.</div>
      <label className="row small" style={{ gap: 8 }}>
        <input type="checkbox" checked={msgs} onChange={(e) => setMsgs(e.target.checked)} />
        Include the messages saved on this device
      </label>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            const { exportMyData } = await import('../lib/export')
            const size = await exportMyData(msgs)
            toast(`Downloaded (${Math.max(1, Math.round(size / 1024))} KB)`, '📦')
          } catch (e: any) {
            toast(e.message || 'Export failed', '⚠️')
          }
          setBusy(false)
        }}
      >
        {busy ? 'Packing…' : <><Ico e="⬇" /> Download my data</>}
      </button>
    </div>
  )
}

/** everything that can't be undone, in one clearly marked place */
function DangerSec() {
  const me = app.use((s) => s.me)!
  const [busy, setBusy] = useState('')
  const [del, setDel] = useState('')
  async function run(what: string, fn: () => Promise<void>) {
    setBusy(what)
    try {
      await fn()
    } catch (e: any) {
      toast(e.message || 'We\'re cooked. Try again?', '⚠️')
    }
    setBusy('')
  }
  const logoutEverywhere = () =>
    run('all', async () => {
      if (!confirm(me.has_login ? 'Log out on every phone, tablet and computer? You can log back in with your username and password.' : "You haven't set a password, so you won't be able to log back in to this account. Log out everywhere anyway?")) return
      await signOutDevice({ scope: 'global' })
      location.reload()
    })
  const clearMessages = () =>
    run('msgs', async () => {
      if (!confirm('Delete all chat messages saved on this device? Your gang keeps their copies.' + (backup.get().on ? ' Your chat backup stays too (delete it under Data).' : ''))) return
      await db.msgs.clear()
      await deviceCleared()
      window.dispatchEvent(new CustomEvent('zeet:msgs'))
      toast('Messages on this device cleared', '🧹')
    })
  const resetSettings = () =>
    run('reset', async () => {
      if (!confirm('Put look & feel, sounds, alerts and other settings on this device back to how they started?')) return
      settings.set(defaultSettings)
      toast('Settings reset', '↩️')
    })
  const deleteAccount = () =>
    run('del', async () => {
      // remove my uploaded pictures first (storage files don't cascade)
      const { data: files } = await sb.storage.from('zeet-media').list(me.id, { limit: 1000 })
      if (files?.length) await sb.storage.from('zeet-media').remove(files.map((f) => `${me.id}/${f.name}`))
      // and the chat backup (anything missed is swept up at night)
      if (backup.get().row) await removeBackup().catch(() => {})
      const { error } = await sb.rpc('zt_delete_account', { p_confirm: del })
      if (error) throw error
      await signOutDevice().catch(() => {})
      localStorage.clear()
      indexedDB.databases?.().then((dbs) => dbs.forEach((d) => d.name && indexedDB.deleteDatabase(d.name)))
      location.href = '/'
    })
  const item = (title: string, desc: string, btn: string, what: string, fn: () => void) => (
    <div className="dangerrow">
      <div className="grow">
        <b>{title}</b>
        <div className="tiny sub">{desc}</div>
      </div>
      <button className="btn danger sm" disabled={!!busy} onClick={fn}>
        {busy === what ? '…' : btn}
      </button>
    </div>
  )
  return (
    <div className="col dangerzone">
      <div className="row" style={{ gap: 10 }}>
        <span style={{ fontSize: 28 }}><Ico e="⚠" /></span>
        <div>
          <h3 style={{ margin: 0, color: 'var(--danger)' }}>Danger zone</h3>
          <div className="tiny sub">These can't be undone. Take a breath before tapping.</div>
        </div>
      </div>
      {item('Log out everywhere', 'Signs you out on every device, including this one.', 'Log out all', 'all', logoutEverywhere)}
      {item('Clear messages on this device', 'Deletes the chat history saved here. Your gang keeps theirs.', 'Clear', 'msgs', clearMessages)}
      {item('Reset settings', 'Puts look & feel, sounds and alerts on this device back to the start.', 'Reset', 'reset', resetSettings)}
      <div className="dangerrow col" style={{ alignItems: 'stretch' }}>
        <div>
          <b>Delete my account</b>
          <div className="tiny sub">
            Permanently deletes your profile, gang, aura, drip, badges, posts and everything else linked to your account from ZeeT's servers. Messages already on your gang's devices stay with them.
          </div>
        </div>
        <input className="in" placeholder={`Type ${me.handle} to confirm`} value={del} onChange={(e) => setDel(e.target.value)} autoCapitalize="none" />
        <button className="btn danger" disabled={!!busy || del.trim().toLowerCase() !== me.handle} onClick={deleteAccount}>
          {busy === 'del' ? 'Deleting…' : 'Delete my account forever'}
        </button>
      </div>
    </div>
  )
}

function AccessSec() {
  const s = settings.use()
  return (
    <div className="col">
      <Row title="Text size">
        <input type="range" min={0.85} max={1.4} step={0.05} value={s.textScale} onChange={(e) => settings.set({ textScale: +e.target.value })} />
      </Row>
      <Row title="Live captions" desc="Shows what people say as text (Chrome, Edge, Safari)"><Toggle on={s.captions} onChange={(v) => settings.set({ captions: v })} /></Row>
      <Row title="High contrast"><Toggle on={s.highContrast} onChange={(v) => settings.set({ highContrast: v })} /></Row>
      <Row title="Reduce motion"><Toggle on={!s.animations} onChange={(v) => settings.set({ animations: !v })} /></Row>
    </div>
  )
}

function KeysSec() {
  const keys = [
    ['M', 'Mute / unmute'],
    ['V', 'Camera on / off'],
    ['S', 'Share screen'],
    ['H', 'Raise / lower hand'],
    ['C', 'Open chat'],
    ['Space (hold)', 'Push to talk'],
    ['1–6', 'Quick reactions'],
    ['Esc Esc', 'Panic: hide everything'],
    ['L', 'Leave room']
  ]
  return (
    <div className="col">
      {keys.map(([k, d]) => (
        <Row key={k} title={d}>
          <span className="kbd">{k}</span>
        </Row>
      ))}
    </div>
  )
}

function UpdateRow() {
  const u = updates.use()
  return u.ready ? (
    <button className="btn primary" onClick={applyUpdate}>
      <Ico e="✨" /> Install update{u.next ? ` v${u.next.version} (build ${u.next.build})` : ''}
    </button>
  ) : (
    <button className="btn" disabled={u.checking} onClick={() => checkForUpdate(true)}>
      {u.checking ? 'Checking…' : <><Ico e="🔄" /> Check for updates</>}
    </button>
  )
}

function AboutSec() {
  const s = app.use()
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone = matchMedia('(display-mode: standalone)').matches
  const [qr, setQr] = useState(false)
  const [doc, setDoc] = useState<DocId | null>(null)
  return (
    <div className="col">
      <div className="row">
        <img src="/icon-192.png" alt="" style={{ width: 64, borderRadius: 16 }} />
        <div>
          <b style={{ fontSize: '1.2em' }}>ZeeT</b>
          <div className="small sub">{versionLabel()} · made for the gang</div>
          <div className="tiny sub">Commit {COMMIT}</div>
        </div>
      </div>
      <UpdateRow />
      <div className="row wrap">
        <button className="btn" onClick={startTour}>
          <Ico e="🧭" /> Take the tour again
        </button>
        <button className="btn" onClick={() => setHelp(true)}>
          <Ico e="❓" /> Help mode
        </button>
      </div>
      <div className="row wrap">
        <button className="btn sm ghost" onClick={() => setDoc('conduct')}><Ico e="📜" /> Code of Conduct</button>
        <button className="btn sm ghost" onClick={() => setDoc('terms')}><Ico e="📄" /> Terms of Service</button>
        <button className="btn sm ghost" onClick={() => setDoc('privacy')}><Ico e="🔐" /> Privacy Policy</button>
      </div>
      <LegalSheet id={doc} onClose={() => setDoc(null)} />
      {standalone ? (
        <div className="small"><Ico e="✅" /> You're using the installed app.</div>
      ) : s.installPrompt ? (
        <button className="btn primary" onClick={() => s.installPrompt!.prompt()}><Ico e="📲" /> Install ZeeT</button>
      ) : isIOS ? (
        <div className="card small">On iPhone/iPad: tap <b>Share</b> <span className="kbd"><Ico e="⬆" /></span> in Safari, then <b>Add to Home Screen</b>.</div>
      ) : (
        <div className="card small">Use your browser menu → <b>Install app</b> or <b>Add to Home screen</b>. On Mac Safari: File → Add to Dock.</div>
      )}
      {isAndroid && !hasWidgetApp() && (
        <div className="card col" style={{ gap: 6 }}>
          <b>ZeeT Android app</b>
          <GetAndroidApp why="Adds home screen widgets, ZeeT Net and the Gang map while ZeeT is closed. Same account, same everything." update={inAndroidApp()} />
        </div>
      )}
      <button className="btn" onClick={() => setQr(true)}><Ico e="🔳" /> QR to get the app on another device</button>
      <Sheet open={qr} onClose={() => setQr(false)} title="Get ZeeT">
        <div className="col center" style={{ alignItems: 'center' }}>
          <QR text={APP_URL} />
          <div className="small sub">{APP_URL.replace('https://', '')}</div>
        </div>
      </Sheet>
      <p className="tiny sub">Calls connect directly between you and your gang (peer-to-peer), so they're private and free. Best with up to about 6 people with cameras on at once.</p>
      <div className="tiny sub about-credits">
        <b>{COPYRIGHT}</b> ZeeT and its name, logo and design belong to {OWNER}.
        <br />
        Open-source parts used with thanks: React Bits by David Haz (MIT + Commons Clause), interactive-particle-network by LeonKohli (MIT), React, Supabase, Dexie and Motion.
      </div>
    </div>
  )
}

/** the avatar emoji as a drop-down: shows your current one, opens a scrollable grid */
function AvatarPick({ value, onPick }: { value: string; onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="avapick">
      <button className="btn avapick-btn" aria-haspopup="listbox" aria-expanded={open} aria-labelledby="ava-label" onClick={() => setOpen(!open)}>
        <span className="row" style={{ gap: 10 }}><span className="ava-now">{value}</span> {open ? 'Pick one' : 'Change'}</span>
        <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="avapick-menu" role="listbox" aria-labelledby="ava-label">
          {EMOJIS.map((e) => (
            <button key={e} role="option" aria-selected={value === e} className={value === e ? 'on' : ''} onClick={() => { onPick(e); setOpen(false) }}>{e}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** the gang's relay use this month (shared budget; at the cap the relay pauses until next month) */
function RelayUse() {
  const [u, setU] = useState<{ bytes: number; cap: number; day: number; dayCap: number } | null>(null)
  useEffect(() => { void relayMonth().then(setU) }, [])
  if (!u) return null
  const gb = (b: number) => (b / 1e9 < 10 ? (b / 1e9).toFixed(1) : Math.round(b / 1e9)).toString()
  const full = u.bytes >= u.cap
  return (
    <div className="tiny sub" style={{ marginTop: -4 }}>
      Relay used this month: {gb(u.bytes)} GB of {gb(u.cap)} GB.{' '}
      {full ? 'The relay is paused until next month, so calls only work when phones can connect directly.' : 'If it runs out, calls that need the relay stop until next month.'}
      <br />
      Your relay use today: {gb(u.day)} GB of {gb(u.dayCap)} GB.{' '}
      {u.day >= u.dayCap ? 'Your relayed calls are voice-only until tomorrow. Direct calls keep video.' : 'Past that, calls that need the relay go voice-only until tomorrow.'}
    </div>
  )
}

/** your own two card colors (like a profile theme): free for everyone */
function CardColors() {
  const me = app.use((x) => x.me)!
  const cur = cardTheme(me.flair)
  const [a, setA] = useState(cur?.[0] || '#b44dff')
  const [b, setB] = useState(cur?.[1] || '#31d8ff')
  const [busy, setBusy] = useState(false)
  const save = async (v: string | null) => {
    setBusy(true)
    const { error } = await sb.rpc('zt_set_card_theme', { p_theme: v })
    setBusy(false)
    if (error) return toast('Could not save your colors', '⚠️')
    await refreshMe()
    toast(v ? 'Card colors saved' : 'Card colors reset', '🎨')
  }
  return (
    <div className="card cardcolors">
      <div className="row between">
        <b>Card colors</b>
        <div className="cardcolors-prev" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} aria-hidden />
      </div>
      <div className="small sub">Pick two colors for your profile card. Free for everyone.</div>
      <div className="row" style={{ gap: 10, marginTop: 8 }}>
        <label className="row small" style={{ gap: 6 }}><input type="color" value={a} onChange={(e) => setA(e.target.value)} aria-label="Card color 1" /> Top</label>
        <label className="row small" style={{ gap: 6 }}><input type="color" value={b} onChange={(e) => setB(e.target.value)} aria-label="Card color 2" /> Bottom</label>
        <span className="grow" />
        {cur && <button className="btn sm ghost" disabled={busy} onClick={() => save(null)}>Reset</button>}
        <button className="btn sm primary" disabled={busy} onClick={() => save(`${a},${b}`)}>Save colors</button>
      </div>
    </div>
  )
}
