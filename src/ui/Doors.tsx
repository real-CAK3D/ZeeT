// Room doors: the room owner (or room admins) add doors that lead somewhere else: a website,
// another ZeeT room, or one of the room activities. Plus the room's switches for the official ZeeT pack.
import { useEffect, useState } from 'react'
import { DoorOpen, Globe, Gamepad2, Tv, Music, Rocket, Star, Trophy, BookOpen, Dumbbell, Plus, Trash2, type LucideIcon } from 'lucide-react'
import { sb } from '../lib/supabase'
import { toast } from '../lib/app'
import { customCommands, dropCustomCache, type CustomCmd } from '../lib/commands'
import { Sheet, Toggle, busyClick } from './kit'
import { Ico } from './icons'

export type Door = { id: number; room_id: string; label: string; kind: 'url' | 'room' | 'game'; target: string; icon: string; color: string; position: number }

export const DOOR_ICONS: Record<string, LucideIcon> = { door: DoorOpen, globe: Globe, gamepad: Gamepad2, tv: Tv, music: Music, rocket: Rocket, star: Star, trophy: Trophy, book: BookOpen, gym: Dumbbell }
const COLORS = ['#8b5cf6', '#ec4899', '#22d3ee', '#4ade80', '#facc15', '#fb923c', '#ef4444', '#f5c542']
export const DOOR_GAMES: Record<string, string> = { games: 'Room games', watch: 'Watch together', board: 'Draw board', polls: 'Polls', timer: 'Timer', workout: 'Workout', sounds: 'Sounds', todo: 'Goals' }
const KIND_LABEL: Record<Door['kind'], string> = { url: 'Website', room: 'Another room', game: 'Activity' }

export function useDoors(roomId: string) {
  const [doors, setDoors] = useState<Door[]>([])
  const load = () => {
    sb.from('zt_room_doors').select('*').eq('room_id', roomId).order('position').order('id').then(({ data }) => setDoors((data as Door[]) || []))
  }
  useEffect(load, [roomId])
  return { doors, reload: load }
}

/** what tapping a door does. onGame is given inside a call (opens that activity). */
export async function openDoor(d: Door, onGame?: (t: string) => void) {
  if (d.kind === 'url') {
    let host = d.target
    try {
      host = new URL(d.target).host
    } catch {
      return toast("That door's link is broken", '⚠️')
    }
    if (!confirm(`This door leads out of ZeeT to ${host}. Go?`)) return
    window.open(d.target, '_blank', 'noopener,noreferrer')
    return
  }
  if (d.kind === 'room') {
    const { joinByCode } = await import('../screens/Rooms')
    const r = await joinByCode(d.target)
    if (r) window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: r }))
    return
  }
  if (onGame) onGame(d.target)
  else toast(`Pull up to the room first, then tap the door to open ${DOOR_GAMES[d.target] || 'it'}`, '🚪')
}

export function DoorStrip({ roomId, canEdit, onGame }: { roomId: string; canEdit: boolean; onGame?: (t: string) => void }) {
  const { doors, reload } = useDoors(roomId)
  const [edit, setEdit] = useState<Door | 'new' | null>(null)
  if (!doors.length && !canEdit) return null
  return (
    <div>
      <div className="doors" role="list" aria-label="Doors">
        {doors.map((d) => {
          const I = DOOR_ICONS[d.icon] || DoorOpen
          return (
            <button
              key={d.id}
              role="listitem"
              className="door"
              style={{ ['--door' as string]: d.color }}
              title={`${KIND_LABEL[d.kind]}: ${d.kind === 'game' ? DOOR_GAMES[d.target] : d.target}`}
              onClick={() => openDoor(d, onGame)}
              onContextMenu={(e) => {
                if (!canEdit) return
                e.preventDefault()
                setEdit(d)
              }}
            >
              <I className="door-ico" size={22} />
              <b>{d.label}</b>
            </button>
          )
        })}
        {canEdit && doors.length < 12 && (
          <button className="door add" onClick={() => setEdit('new')} aria-label="Add a door">
            <Plus size={22} />
            <b>Add door</b>
          </button>
        )}
      </div>
      {canEdit && doors.length > 0 && <div className="tiny sub">Long-press or right-click a door to change it.</div>}
      {edit && <DoorEditor roomId={roomId} door={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), reload())} />}
    </div>
  )
}

function DoorEditor({ roomId, door, onClose, onSaved }: { roomId: string; door: Door | null; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(door?.label || '')
  const [kind, setKind] = useState<Door['kind']>(door?.kind || 'url')
  const [target, setTarget] = useState(door?.target || '')
  const [icon, setIcon] = useState(door?.icon || 'door')
  const [color, setColor] = useState(door?.color || COLORS[0])
  const save = async () => {
    const t = kind === 'url' && target && !/^https?:\/\//i.test(target) ? 'https://' + target.trim() : target.trim()
    const { error } = await sb.rpc('zt_door_save', { p_room: roomId, p_id: door?.id ?? null, p_label: label, p_kind: kind, p_target: t, p_icon: icon, p_color: color })
    if (error) return toast(error.message, '⚠️')
    toast(door ? 'Door updated' : 'Door added. Bet.', '🚪')
    onSaved()
  }
  const remove = async () => {
    if (!door || !confirm(`Remove the "${door.label}" door?`)) return
    const { error } = await sb.rpc('zt_door_delete', { p_id: door.id })
    if (error) return toast(error.message, '⚠️')
    onSaved()
  }
  return (
    <Sheet open onClose={onClose} title={door ? 'Change door' : 'Add a door'} portal>
      <label className="slbl">Name</label>
      <input className="in" value={label} maxLength={30} placeholder="Game night, Our playlist…" onChange={(e) => setLabel(e.target.value)} />
      <label className="slbl">Leads to</label>
      <div className="seg">
        {(Object.keys(KIND_LABEL) as Door['kind'][]).map((k) => (
          <button key={k} className={kind === k ? 'on' : ''} onClick={() => (setKind(k), setTarget(k === 'game' ? 'games' : ''))}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <div style={{ marginTop: 8 }}>
        {kind === 'url' && <input className="in" inputMode="url" placeholder="https://…" value={target} maxLength={290} onChange={(e) => setTarget(e.target.value)} />}
        {kind === 'room' && <input className="in" placeholder="Room code, like AB12CD" value={target} maxLength={6} onChange={(e) => setTarget(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />}
        {kind === 'game' && (
          <div className="row wrap" style={{ gap: 6 }}>
            {Object.entries(DOOR_GAMES).map(([k, l]) => (
              <button key={k} className={'chip' + (target === k ? ' on' : '')} onClick={() => setTarget(k)}>{l}</button>
            ))}
          </div>
        )}
        <div className="tiny sub" style={{ marginTop: 6 }}>
          {kind === 'url' ? 'People get asked before they leave ZeeT.' : kind === 'room' ? "People still need that room's OK if it's locked." : 'Opens that activity for whoever taps it in the room.'}
        </div>
      </div>
      <label className="slbl">Look</label>
      <div className="row wrap" style={{ gap: 6 }}>
        {Object.entries(DOOR_ICONS).map(([k, I]) => (
          <button key={k} className={'chip' + (icon === k ? ' on' : '')} aria-label={k} onClick={() => setIcon(k)}><I size={18} /></button>
        ))}
      </div>
      <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
        {COLORS.map((c) => (
          <button key={c} className={'am-bg' + (color === c ? ' on' : '')} aria-label={'Colour ' + c} style={{ background: c }} onClick={() => setColor(c)} />
        ))}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        {door && <button className="btn" onClick={busyClick(remove)}><Trash2 size={16} /> Remove</button>}
        <button className="btn primary grow" disabled={!label.trim() || !target.trim()} onClick={busyClick(save)}>{door ? 'Save door' : 'Add door'}</button>
      </div>
    </Sheet>
  )
}

/** Room mods switch the official ZeeT pack on or off for this room */
export function RoomCommands({ roomId, canEdit }: { roomId: string; canEdit: boolean }) {
  const [list, setList] = useState<CustomCmd[]>([])
  const load = () => customCommands(true, roomId).then((l) => setList(l.filter((c) => c.official)), () => {})
  useEffect(() => {
    load()
  }, [roomId])
  const set = async (c: CustomCmd, on: boolean) => {
    const { error } = await sb.rpc('zt_room_cmd_set', { p_room: roomId, p_cmd: c.id, p_on: on })
    if (error) return toast(error.message, '⚠️')
    dropCustomCache()
    setList((l) => l.map((x) => (x.id === c.id ? { ...x, off: !on } : x)))
  }
  if (!list.length) return null
  return (
    <div>
      <div className="sub small" style={{ marginBottom: 6 }}>
        <Ico e="🤖" /> The ZeeT pack: commands everyone can use. {canEdit ? 'Switch off any you don’t want in this room.' : 'Room mods can switch them off.'}
      </div>
      {list.map((c) => (
        <div key={c.name} className="cmd-switch">
          <div className="grow" style={{ minWidth: 0 }}>
            <b>/{c.name}</b> <span className="sub small">{c.about}</span>
            <div className="tiny sub ellipsis">{c.template}</div>
          </div>
          <Toggle on={!c.off} onChange={(v: boolean) => (canEdit ? set(c, v) : toast('Only room mods can change this', '🛡️'))} />
        </div>
      ))}
    </div>
  )
}
