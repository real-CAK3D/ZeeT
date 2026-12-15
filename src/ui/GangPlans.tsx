// Gang plans: plan a hangout (a football game, a movie night, a park meetup) and your gang sees it
// on the Gang map. People tap Going; at the spot they tap "I'm here", which checks their location
// once against the plan's spot (within 300 m). Only the status is saved, never where you are.
import { useState } from 'react'
import { CalendarPlus, MapPin, Check, Navigation, Trash2, Users, LocateFixed, Hand } from 'lucide-react'
import { sb, type Profile } from '../lib/supabase'
import { toast } from '../lib/app'
import { Sheet } from './kit'

export type Plan = {
  id: number; created_by: string; title: string; place: string | null
  lat: number | null; lng: number | null; starts_at: string; ends_at: string
  zt_plan_people: { user_id: string; status: 'going' | 'here' }[]
}
export type Draft = { title: string; place: string; at: string; hours: number; spot: 'none' | 'here' | 'map'; lat?: number; lng?: number }

export const loadPlans = async () => {
  const { data } = await sb.from('zt_plans').select('*, zt_plan_people(user_id, status)')
    .gt('ends_at', new Date().toISOString()).order('starts_at').limit(40)
  return (data as Plan[]) || []
}

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
export const newDraft = (): Draft => {
  const d = new Date(Date.now() + 3600e3)
  d.setMinutes(0, 0, 0)
  return { title: '', place: '', at: localInput(d), hours: 2, spot: 'none' }
}
const when = (p: Plan) => {
  const s = new Date(p.starts_at), e = new Date(p.ends_at)
  const day = s.toDateString() === new Date().toDateString() ? 'Today' : s.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return `${day} · ${t(s)} to ${t(e)}`
}
const live = (p: Plan) => Date.now() >= +new Date(p.starts_at) - 30 * 60000 && Date.now() <= +new Date(p.ends_at)
const where = () => new Promise<GeolocationPosition>((ok, no) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
  : no(new Error('no gps')))

export function PlansSheet({ open, onClose, plans, people, meId, reload, draft, setDraft, onPick, onShow }: {
  open: boolean; onClose: () => void; plans: Plan[]; people: Record<string, Profile>; meId: string; reload: () => void
  draft: Draft | null; setDraft: (d: Draft | null) => void; onPick: () => void; onShow: (p: Plan) => void
}) {
  const [busy, setBusy] = useState(false)
  const name = (id: string) => (id === meId ? 'You' : people[id]?.display_name)

  const save = async () => {
    if (!draft) return
    setBusy(true)
    try {
      let { lat, lng } = draft
      if (draft.spot === 'here') {
        const pos = await where().catch(() => null)
        if (!pos) { toast("Couldn't get your spot. Allow location or pick on the map.", '📍'); return }
        ;({ latitude: lat, longitude: lng } = pos.coords)
      }
      const start = new Date(draft.at)
      const { data, error } = await sb.from('zt_plans').insert({
        title: draft.title.trim(), place: draft.place.trim() || null,
        lat: draft.spot === 'none' ? null : lat, lng: draft.spot === 'none' ? null : lng,
        starts_at: start.toISOString(), ends_at: new Date(+start + draft.hours * 3600e3).toISOString()
      }).select('id').single()
      if (error) { toast(/row-level/.test(error.message) ? 'Max 10 plans at once, and pick a time from now on.' : error.message, '⚠️'); return }
      await sb.from('zt_plan_people').insert({ plan_id: data.id, status: 'going' })
      toast('Plan dropped. Your gang can see it.', '📅')
      setDraft(null)
      reload()
    } finally { setBusy(false) }
  }

  const going = async (p: Plan, on: boolean) => {
    const r = on ? await sb.from('zt_plan_people').insert({ plan_id: p.id, status: 'going' }) : await sb.from('zt_plan_people').delete().eq('plan_id', p.id).eq('user_id', meId)
    if (r.error) toast(r.error.message, '⚠️')
    reload()
  }
  const here = async (p: Plan) => {
    setBusy(true)
    try {
      const pos = p.lat == null ? null : await where().catch(() => null)
      if (p.lat != null && !pos) { toast('Allow location so ZeeT can check you are there. It is checked once and not saved.', '📍'); return }
      const { data, error } = await sb.rpc('zt_plan_checkin', { p_plan: p.id, p_lat: pos?.coords.latitude ?? null, p_lng: pos?.coords.longitude ?? null })
      if (error) return toast(error.message, '⚠️')
      const msg: Record<string, [string, string]> = {
        here: ["You're checked in. The gang can see you're here.", '📍'],
        far: ["You're not at the spot yet (need to be within about 300 m).", '🧭'],
        early: ['Too early. Check in from 30 min before it starts.', '⏰'],
        over: ['This plan is over.', '🏁'], gone: ['This plan is gone.', '👻']
      }
      toast(...(msg[data as string] || ['Hmm, try again.', '⚠️']))
      reload()
    } finally { setBusy(false) }
  }
  const remove = async (p: Plan) => {
    if (!confirm(`Delete "${p.title}"? Your gang won't see it any more.`)) return
    await sb.from('zt_plans').delete().eq('id', p.id)
    reload()
  }

  return (
    <Sheet open={open} onClose={onClose} title={draft ? 'New gang plan' : 'Gang plans'} portal>
      {draft ? (
        <div className="col" style={{ gap: 10 }}>
          <input className="in" placeholder="What's the plan? (Football game, movie night...)" maxLength={80} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <input className="in" placeholder="Place name (optional)" maxLength={120} value={draft.place} onChange={(e) => setDraft({ ...draft, place: e.target.value })} />
          <div className="row" style={{ gap: 8 }}>
            <input className="in grow" type="datetime-local" value={draft.at} onChange={(e) => setDraft({ ...draft, at: e.target.value })} aria-label="Starts" />
            <select className="in" value={draft.hours} onChange={(e) => setDraft({ ...draft, hours: +e.target.value })} aria-label="How long">
              {[1, 2, 3, 4, 6, 8, 12].map((h) => <option key={h} value={h}>{h} h</option>)}
            </select>
          </div>
          <div className="small">Spot on the map</div>
          <div className="seg">
            <button className={draft.spot === 'none' ? 'on' : ''} onClick={() => setDraft({ ...draft, spot: 'none' })}>No spot</button>
            <button className={draft.spot === 'here' ? 'on' : ''} onClick={() => setDraft({ ...draft, spot: 'here' })}><LocateFixed size={14} /> Where I am</button>
            <button className={draft.spot === 'map' ? 'on' : ''} onClick={onPick}><MapPin size={14} /> {draft.spot === 'map' && draft.lat != null ? 'Picked' : 'Tap the map'}</button>
          </div>
          <p className="tiny sub" style={{ margin: 0 }}>Only your gang sees plans. With a spot, people can check in when they get there (their location is checked once, not saved). Don't use your home address.</p>
          <div className="row">
            <button className="btn grow" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn primary grow" disabled={busy || !draft.title.trim() || (draft.spot === 'map' && draft.lat == null)} onClick={save}><CalendarPlus size={16} /> Drop the plan</button>
          </div>
        </div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          <button className="btn primary block" onClick={() => setDraft(newDraft())}><CalendarPlus size={16} /> Make a plan</button>
          {!plans.length && <div className="small sub" style={{ textAlign: 'center', padding: 12 }}>No plans yet. Start one and your gang will see it here and on the map.</div>}
          {plans.map((p) => {
            const mine = p.zt_plan_people.find((x) => x.user_id === meId)
            const ppl = [...p.zt_plan_people].sort((a, b) => (a.status === 'here' ? -1 : 1) - (b.status === 'here' ? -1 : 1))
            const known = ppl.filter((x) => name(x.user_id))
            const others = ppl.length - known.length
            return (
              <div key={p.id} className="card plan-card">
                <div className="row" style={{ gap: 8 }}>
                  <b className="grow">{p.title}</b>
                  {live(p) && <span className="plan-live">LIVE</span>}
                </div>
                <div className="tiny sub">{when(p)}{p.place ? ` · ${p.place}` : ''} · by {name(p.created_by) || 'someone'}</div>
                <div className="tiny plan-ppl">
                  <Users size={13} /> {ppl.length ? known.map((x) => <span key={x.user_id} className={x.status === 'here' ? 'here' : ''}>{name(x.user_id)}{x.status === 'here' ? ' (here)' : ''}</span>) : 'Nobody yet'}
                  {others > 0 && <span>+{others} more</span>}
                </div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {mine ? <button className="btn sm" onClick={() => going(p, false)}><Check size={14} /> Going</button> : <button className="btn sm primary" onClick={() => going(p, true)}><Hand size={14} /> I'm going</button>}
                  {live(p) && mine?.status !== 'here' && <button className="btn sm" disabled={busy} onClick={() => here(p)}><MapPin size={14} /> I'm here</button>}
                  {p.lat != null && <button className="btn sm" onClick={() => onShow(p)}><Navigation size={14} /> Map</button>}
                  {p.created_by === meId && <button className="iconbtn" aria-label="Delete plan" onClick={() => remove(p)}><Trash2 size={16} /></button>}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Sheet>
  )
}
