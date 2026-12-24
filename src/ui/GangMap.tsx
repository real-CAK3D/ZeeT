// Gang map: an opt-in map where your gang shows up as little avatars.
// Turning it on takes two steps (agree, then confirm) so nobody shares their spot by accident.
// Zoom in close on someone and their avatar waves and says hi.
import { useEffect, useRef, useState } from 'react'
import { useBack } from '../lib/back'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { X, MapPin, Ghost, LocateFixed, Shuffle, Palette, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { GetAndroidApp, inAndroidApp } from './GetApp'
import { PlansSheet, loadPlans, type Plan, type Draft } from './GangPlans'
import { app, toast, updateProfile } from '../lib/app'
import { sb, type Profile } from '../lib/supabase'
import { gangMap } from '../lib/gangmap'
import { avatarUri, defaultAvatar, partsFor, fuzz, BGS, STYLE_LABEL, type MapAvatar, type StyleId } from '../lib/mapavatar'
import { Sheet } from './kit'
import { hasBgApp } from './ZeetNet'

type Spot = { user_id: string; lat: number; lng: number; precise: boolean; updated_at: string }
const CONSENT = 'zeet:map-consent'
const WAVE_ZOOM = 16
const HELLOS = ['ZeeT!', 'hi!', 'wsg!', 'yo!']

export default function GangMap() {
  const open = gangMap.use((s) => s.open)
  return createPortal(<AnimatePresence>{open && <MapScreen key="map" />}</AnimatePresence>, document.body)
}

function MapScreen() {
  const me = app.use((s) => s.me)!
  const friends = app.use((s) => s.friends)
  const [mode, setMode] = useState<'precise' | 'nearby' | null>(() => (localStorage.getItem(CONSENT) as 'precise' | 'nearby') || null)
  const [sharing, setSharing] = useState<boolean | null>(null)
  const [step, setStep] = useState<'intro' | 'confirm' | null>(null)
  const [agree, setAgree] = useState(false)
  const [pick, setPick] = useState<'precise' | 'nearby'>('nearby')
  const [maker, setMaker] = useState(false)
  const [spots, setSpots] = useState<Spot[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [showPlans, setShowPlans] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [picking, setPicking] = useState(false)
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null)
  const reloadPlans = () => loadPlans().then(setPlans)
  const close = () => gangMap.set({ open: false })
  useBack(true, close)

  // am I on the map right now?
  useEffect(() => {
    sb.from('zt_locations').select('user_id, precise').eq('user_id', me.id).maybeSingle().then(({ data }) => {
      setSharing(!!data)
      // the saved spot is the truth (this device may not know the mode, e.g. a second phone)
      if (data) {
        const m = data.precise ? 'precise' : 'nearby'
        localStorage.setItem(CONSENT, m)
        setMode(m)
      }
    })
  }, [me.id])

  const share = (m: 'precise' | 'nearby') =>
    new Promise<void>((done) => {
      if (!('geolocation' in navigator)) {
        toast("This phone can't share location", '⚠️')
        return done()
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const p = fuzz(pos.coords.latitude, pos.coords.longitude, m === 'precise')
          const { error } = await sb.from('zt_locations').upsert({ user_id: me.id, lat: p.lat, lng: p.lng, precise: m === 'precise' })
          if (error) toast(error.message, '⚠️')
          else {
            setSharing(true)
            loadSpots()
          }
          done()
        },
        (e) => {
          toast(e.code === 1 ? 'Location is blocked for ZeeT. Allow it in your browser settings.' : "Couldn't find you rn. Try again outside or with Wi-Fi on.", '📍')
          done()
        },
        { enableHighAccuracy: m === 'precise', timeout: 15000, maximumAge: 60000 }
      )
    })

  const loadSpots = () => sb.from('zt_locations').select('*').then(({ data }) => setSpots((data as Spot[]) || []))
  useEffect(() => {
    loadSpots()
    reloadPlans()
    const t = setInterval(() => { loadSpots(); reloadPlans() }, 30000)
    return () => clearInterval(t)
  }, [])
  // while the map is open, keep my spot fresh (every 2 minutes)
  useEffect(() => {
    if (!mode || !sharing) return
    share(mode)
    const t = setInterval(() => share(mode), 120000)
    return () => clearInterval(t)
  }, [mode, sharing === true])

  const ghost = async () => {
    await sb.from('zt_locations').delete().eq('user_id', me.id)
    localStorage.removeItem(CONSENT)
    setMode(null)
    setSharing(false)
    loadSpots()
    toast("Ghost mode on. You're off the map.", '👻')
  }

  const people: Record<string, Profile> = { [me.id]: me }
  for (const f of friends) if (f.status === 'accepted') people[f.profile.id] = f.profile

  return (
    <motion.div className="gmap" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }}>
      <MapView spots={spots.filter((s) => people[s.user_id])} people={people} meId={me.id} plans={plans} flyTo={flyTo}
        onPlan={() => setShowPlans(true)}
        onPick={picking ? (lat, lng) => { setDraft((d) => d && { ...d, spot: 'map', lat, lng }); setPicking(false); setShowPlans(true) } : undefined} />
      {picking && <div className="gmap-pick card small"><MapPin size={14} /> Tap the map where the plan is <button className="btn sm" onClick={() => { setPicking(false); setShowPlans(true) }}>Cancel</button></div>}
      <div className="gmap-top">
        <button className="iconbtn" aria-label="Close map" onClick={close}><X size={20} /></button>
        <b className="grow">Gang map</b>
        <button className="btn" onClick={() => setShowPlans(true)}><CalendarDays size={16} /> Plans{plans.length ? <span className="plan-count">{plans.length}</span> : null}</button>
        <button className="btn" onClick={() => setMaker(true)}><Palette size={16} /> My avatar</button>
      </div>
      <div className="gmap-bottom card">
        {sharing ? (
          <>
            <div className="small grow">
              <MapPin size={14} /> Your gang sees you {mode === 'precise' ? 'exactly where you are' : 'around your area (about 1 km)'}.
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              <button className="btn" onClick={() => { const m = mode === 'precise' ? 'nearby' : 'precise'; localStorage.setItem(CONSENT, m); setMode(m) }}>
                <LocateFixed size={16} /> {mode === 'precise' ? 'Switch to nearby' : 'Switch to exact'}
              </button>
              <button className="btn" onClick={ghost}><Ghost size={16} /> Ghost mode</button>
            </div>
            <BgShare />
          </>
        ) : sharing === false ? (
          <>
            <div className="small grow">You're not on the map. Only your gang could ever see you, and you can go ghost anytime.</div>
            <button className="btn primary" onClick={() => { setAgree(false); setStep('intro') }}><MapPin size={16} /> Show me on the map</button>
          </>
        ) : null}
      </div>

      <Sheet open={step === 'intro'} onClose={() => setStep(null)} title="Share your location?" portal>
        <div className="col" style={{ gap: 10 }}>
          <p className="small" style={{ margin: 0 }}>Your gang (and only your gang) will see your avatar on the map. People in your rooms who aren't in your gang won't.</p>
          <div className="seg">
            <button className={pick === 'nearby' ? 'on' : ''} onClick={() => setPick('nearby')}>Nearby (~1 km)</button>
            <button className={pick === 'precise' ? 'on' : ''} onClick={() => setPick('precise')}>Exact spot</button>
          </div>
          <p className="tiny sub" style={{ margin: 0 }}>
            {pick === 'nearby' ? 'Your phone rounds your spot to about 1 km before sending it, so nobody gets your exact address.' : 'Your gang sees exactly where you are. Only pick this if you trust everyone in it.'} It updates while the map is open and disappears after a day.
          </p>
          <label className="row small" style={{ gap: 8 }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I understand my gang will see where I am
          </label>
          <button className="btn primary block" disabled={!agree} onClick={() => setStep('confirm')}>Next</button>
        </div>
      </Sheet>
      <Sheet open={step === 'confirm'} onClose={() => setStep(null)} title="You sure?" portal>
        <div className="col" style={{ gap: 10 }}>
          <p className="small" style={{ margin: 0 }}>
            Turning on the map with <b>{pick === 'nearby' ? 'nearby (~1 km)' : 'your exact spot'}</b>. You can go ghost anytime from the map.
          </p>
          <div className="row">
            <button className="btn grow" onClick={() => setStep(null)}>Nah, cancel</button>
            <button className="btn primary grow" onClick={async () => { localStorage.setItem(CONSENT, pick); setMode(pick); setStep(null); await share(pick) }}>Yes, put me on</button>
          </div>
        </div>
      </Sheet>
      <AvatarMaker open={maker} onClose={() => setMaker(false)} />
      <PlansSheet open={showPlans} onClose={() => { setShowPlans(false); setDraft(null) }} plans={plans} people={people} meId={me.id} reload={reloadPlans}
        draft={draft} setDraft={setDraft} onPick={() => { setShowPlans(false); setPicking(true) }}
        onShow={(p) => { setShowPlans(false); setFlyTo([p.lat!, p.lng!]) }} />
    </motion.div>
  )
}

function MapView({ spots, people, meId, plans, flyTo, onPlan, onPick }: {
  spots: Spot[]; people: Record<string, Profile>; meId: string; plans: Plan[]; flyTo: [number, number] | null
  onPlan: () => void; onPick?: (lat: number, lng: number) => void
}) {
  const planMarks = useRef<L.Marker[]>([])
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const markers = useRef<Record<string, L.Marker>>({})
  const [zoom, setZoom] = useState(3)
  const centred = useRef(false)

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, attributionControl: true, worldCopyJump: true }).setView([30, -40], 3)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' }).addTo(m)
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    m.on('zoomend', () => setZoom(m.getZoom()))
    m.on('click', (e: L.LeafletMouseEvent) => pickRef.current?.(e.latlng.lat, e.latlng.lng))
    map.current = m
    return () => {
      m.remove()
      map.current = null
      markers.current = {}
    }
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const close = zoom >= WAVE_ZOOM
    const seen = new Set<string>()
    for (const s of spots) {
      const p = people[s.user_id]
      seen.add(s.user_id)
      const a: MapAvatar = (p.map_avatar as MapAvatar) || defaultAvatar(p.id)
      const hello = HELLOS[p.id.charCodeAt(0) % HELLOS.length]
      const html = `<div class="gm-pin${close ? ' wave' : ''}${s.user_id === meId ? ' me' : ''}">${close ? `<span class="gm-bubble">${hello}</span>` : ''}${a.photo && p.avatar_url ? `<img class="gm-photo" src="${escapeHtml(p.avatar_url)}" alt=""/>` : `<img src="${avatarUri(a, close)}" alt=""/>`}<span class="gm-name">${escapeHtml(s.user_id === meId ? 'You' : p.display_name)}</span></div>`
      const icon = L.divIcon({ html, className: 'gm-icon', iconSize: [64, 80], iconAnchor: [32, 72] })
      const ll: L.LatLngExpression = [s.lat, s.lng]
      const mk = markers.current[s.user_id]
      if (mk) mk.setLatLng(ll).setIcon(icon)
      else {
        markers.current[s.user_id] = L.marker(ll, { icon, title: p.display_name })
          .addTo(m)
          .on('click', () => m.flyTo(ll, Math.max(m.getZoom(), WAVE_ZOOM), { duration: 0.8 }))
      }
    }
    for (const id of Object.keys(markers.current)) if (!seen.has(id)) {
      markers.current[id].remove()
      delete markers.current[id]
    }
    if (!centred.current && spots.length) {
      centred.current = true
      const mine = spots.find((s) => s.user_id === meId)
      if (mine) m.setView([mine.lat, mine.lng], 12)
      else m.fitBounds(L.latLngBounds(spots.map((s) => [s.lat, s.lng] as [number, number])).pad(0.4), { maxZoom: 12 })
    }
  }, [spots, people, zoom])

  // plan pins: a calendar tag with the title and how many are going / here
  useEffect(() => {
    const m = map.current
    if (!m) return
    planMarks.current.forEach((x) => x.remove())
    planMarks.current = plans.filter((p) => p.lat != null).map((p) => {
      const hereN = p.zt_plan_people.filter((x) => x.status === 'here').length
      const html = `<div class="gm-plan"><b>${escapeHtml(p.title)}</b><span>${p.zt_plan_people.length} going${hereN ? ` · ${hereN} here` : ''}</span></div>`
      return L.marker([p.lat!, p.lng!], { icon: L.divIcon({ html, className: 'gm-icon', iconSize: [150, 46], iconAnchor: [75, 46] }), title: p.title, zIndexOffset: -100 })
        .addTo(m).on('click', onPlan)
    })
    const first = plans.find((p) => p.lat != null)
    if (!centred.current && !spots.length && first) { centred.current = true; m.setView([first.lat!, first.lng!], 13) }
  }, [plans])
  useEffect(() => { if (flyTo) map.current?.flyTo(flyTo, 16, { duration: 0.8 }) }, [flyTo])
  useEffect(() => { el.current?.classList.toggle('picking', !!onPick) }, [onPick])

  return <div ref={el} className="gmap-canvas" />
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function AvatarMaker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const [a, setA] = useState<MapAvatar>(() => (me.map_avatar as MapAvatar) || defaultAvatar(me.id))
  const [wave, setWave] = useState(false)
  const parts = partsFor(a.style)
  const cycle = (key: string, values: string[], dir: number) => {
    const cur = a.parts[key]
    const i = cur ? values.indexOf(cur) : -1
    const next = values[(i + dir + values.length) % values.length]
    setA({ ...a, parts: { ...a.parts, [key]: next } })
  }
  const save = async () => {
    await updateProfile({ map_avatar: a })
    toast('Avatar saved. Lookin clean.', '✨')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Make your avatar" portal>
      <div className="col" style={{ gap: 10 }}>
        <div className="seg">
          <button className={!a.photo ? 'on' : ''} onClick={() => setA({ ...a, photo: false })}>Drawn avatar</button>
          <button className={a.photo ? 'on' : ''} onClick={() => setA({ ...a, photo: true })}>My pic / Bitmoji</button>
        </div>
        {a.photo ? (
          me.avatar_url ? (
            <img className="am-preview gm-photo" src={me.avatar_url} alt="Your picture" style={{ objectFit: 'cover', borderRadius: '50%' }} />
          ) : (
            <div className="small sub" style={{ textAlign: 'center' }}>Add a profile picture first (Settings → Profile → Use my Bitmoji).</div>
          )
        ) : (
        <motion.img key={JSON.stringify(a) + wave} className="am-preview" src={avatarUri(a, wave)} alt="Your avatar" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={() => setWave(!wave)} />
        )}
        <div className="tiny sub" style={{ textAlign: 'center' }}>{a.style === 'notionists' ? 'Tap it to see your wave' : 'Sketch avatars wave when your gang zooms in. Others bounce.'}</div>
        <div className="seg">
          {(Object.keys(STYLE_LABEL) as StyleId[]).map((st) => (
            <button key={st} className={a.style === st ? 'on' : ''} onClick={() => setA({ ...a, style: st, parts: {} })}>{STYLE_LABEL[st]}</button>
          ))}
        </div>
        <div className="am-parts">
          {parts.map((p) => (
            <div key={p.key} className="am-part">
              <button className="iconbtn" aria-label={'Previous ' + p.label} onClick={() => cycle(p.key, p.values, -1)}><ChevronLeft size={16} /></button>
              <span className="small grow" style={{ textAlign: 'center' }}>{p.label}{a.parts[p.key] === 'none' ? ': none' : ''}</span>
              <button className="iconbtn" aria-label={'Next ' + p.label} onClick={() => cycle(p.key, p.values, 1)}><ChevronRight size={16} /></button>
            </div>
          ))}
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {BGS.map((b) => (
            <button key={b} className={'am-bg' + (a.bg === b ? ' on' : '')} aria-label={'Background ' + b} style={{ background: b === 'transparent' ? 'repeating-conic-gradient(#8884 0 25%, transparent 0 50%) 0 0/10px 10px' : '#' + b }} onClick={() => setA({ ...a, bg: b })} />
          ))}
        </div>
        <div className="row">
          <button className="btn grow" onClick={() => setA({ ...a, seed: Math.random().toString(36).slice(2), parts: {} })}><Shuffle size={16} /> Random</button>
          <button className="btn primary grow" onClick={save}>Save</button>
        </div>
        <div className="tiny sub" style={{ textAlign: 'center' }}>Art by DiceBear (public domain styles)</div>
      </div>
    </Sheet>
  )
}

/** Android app only: keep my spot fresh while ZeeT is closed or the phone is locked (a native service does it) */
function BgShare() {
  const [last, setLast] = useState<string | null | undefined>(undefined)
  useEffect(() => { sb.rpc('zt_loc_bg').then(({ data }) => setLast((data as string | null) ?? null)) }, [])
  const isAndroid = /Android/i.test(navigator.userAgent)
  if (!isAndroid) return <div className="tiny sub">Your spot updates while ZeeT is open. On the Android app it can also stay fresh when ZeeT is closed.</div>
  if (!hasBgApp()) return <GetAndroidApp why="Get the ZeeT Android app to keep your spot fresh even when ZeeT is closed." update={inAndroidApp()} />
  const on = !!last && Date.now() - new Date(last).getTime() < 30 * 60000
  const open = async () => {
    const { data, error } = await sb.rpc('zt_loc_handoff')
    if (error || !data) return toast("Couldn't turn it on, try again", '⚠️')
    location.href = `intent://open?c=${data}#Intent;scheme=zeetlocation;package=com.cak3d.zeet;end`
  }
  return (
    <div className="row between wrap" style={{ gap: 6 }}>
      <div className="tiny sub grow">{on ? 'Stays fresh even when ZeeT is closed or your screen is locked.' : 'Only updates while ZeeT is open.'}</div>
      <button className={'btn sm' + (on ? '' : ' primary')} onClick={open}>{on ? 'Background settings' : 'Keep it fresh when closed'}</button>
    </div>
  )
}
