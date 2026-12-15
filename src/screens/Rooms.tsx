import { useEffect, useState } from 'react'
import { RoomBots } from '../ui/RoomBots'
import { ReviewRoomCode } from '../ui/ReviewRoom'
import { motion } from 'motion/react'
import { app, loadRooms, toast, copyText, addFriend, lobbyBroadcast, setRoomFlag, leaveRoom, joinGroup, sendToUserLive, type MyRoom } from '../lib/app'
import { settings } from '../lib/settings'
import { GroupsList, GroupDetail } from './Groups'
import { sb, APP_URL, roleRank, type Room, type Profile } from '../lib/supabase'
import { MODE_THEMES } from '../lib/theme'
import { alerts, toggleAlert } from '../lib/alerts'
import { sfx } from '../lib/sounds'
import { Avatar, QR, Sheet, Toggle, confetti, timeAgo, Name, TitleTag } from '../ui/kit'
import { Ico, iconize } from '../ui/icons'
import { DoorStrip, RoomCommands } from '../ui/Doors'

const openRoom = (r: Room) => window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: r }))

/** Join with a code. Returns the room if you're in, null if knocking/denied. */
export async function joinByCode(code: string): Promise<Room | null> {
  const { data, error } = await sb.rpc('zt_join_room', { p_code: code })
  if (error) {
    toast(error.message, '⚠️')
    return null
  }
  if (data.status === 'joined') {
    await loadRooms()
    const r = app.get().rooms.find((x) => x.id === data.room_id)
    return r || null
  }
  if (data.status === 'knocking') {
    sfx('knock')
    toast(`🔒 ${data.room_name} is locked. Knocking… a mod will let you in.`, '🚪')
    lobbyBroadcast('knock', { room: data.room_id, name: app.get().me?.display_name, avatar: app.get().me?.avatar })
    waitForKnock(data.room_id, code)
    return null
  }
  toast(data.reason, '🚫')
  return null
}

const knockWaits = new Set<string>()
function waitForKnock(roomId: string, code: string) {
  if (knockWaits.has(roomId)) return // already waiting at this door
  knockWaits.add(roomId)
  const start = Date.now()
  const done = () => {
    clearInterval(t)
    knockWaits.delete(roomId)
  }
  const t = setInterval(async () => {
    const { data } = await sb.from('zt_knocks').select('status').eq('room_id', roomId).eq('user_id', app.get().userId).order('id', { ascending: false }).limit(1).maybeSingle()
    if (data?.status === 'approved') {
      done()
      toast("You're in. W!", '🎉')
      const r = await joinByCode(code)
      if (r) openRoom(r)
    } else if (data?.status === 'denied') {
      done()
      toast('Your request to join was declined', '🙅')
    } else if (Date.now() - start > 5 * 60000) {
      done()
      toast('Nobody answered the door. Run it back later?', '🚪')
    }
  }, 3000)
}

export async function handleScan(text: string) {
  try {
    const u = new URL(text)
    const m = u.pathname.match(/^\/(j|f|g)\/([A-Za-z0-9_]+)/)
    if (m?.[1] === 'j') {
      const r = await joinByCode(m[2])
      if (r) openRoom(r)
      return
    }
    if (m?.[1] === 'g') {
      if (await joinGroup(m[2])) app.set({ tab: 'rooms' })
      return
    }
    if (m?.[1] === 'f') return addFriend(m[2])
    // only follow links to ZeeT itself, never to look-alike sites
    if (['zeetchat.vercel.app', 'zeet-app.vercel.app', location.hostname].includes(u.hostname)) return (location.href = text)
    toast('That QR code is not a ZeeT link', '⚠️')
    return
  } catch {
    if (/^[A-Z0-9]{6}$/i.test(text)) {
      const r = await joinByCode(text)
      if (r) openRoom(r)
      return
    }
    if (/^[A-Z0-9]{7}$/i.test(text)) {
      await joinGroup(text)
      return
    }
  }
  toast("That QR code isn't a ZeeT code", '🤔')
}

const ROOM_EMOJIS = ['💬', '📚', '💪', '🎮', '🛋️', '🎧', '🍿', '🧠', '🏀', '🎨', '🎤', '🌙', '🔥', '👑', '☕', '🧪']

export function CreateRoomSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('💬')
  const [mode, setMode] = useState<Room['mode']>('chill')
  const [locked, setLocked] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} title="New room">
      <div className="col">
        <input className="in" placeholder="Room name (e.g. Late night study)" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="tabs">
          {ROOM_EMOJIS.map((e) => (
            <button key={e} className={'chip' + (emoji === e ? ' on' : '')} style={{ fontSize: 20 }} onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
        <div className="sub small">Mode (sets the theme and tools)</div>
        <div className="grid3" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
          {(Object.keys(MODE_THEMES) as Room['mode'][]).map((m) => (
            <motion.button
              key={m}
              whileTap={{ scale: 0.93 }}
              className="card center"
              onClick={() => setMode(m)}
              style={{ padding: 10, borderColor: mode === m ? MODE_THEMES[m].accent : undefined, background: mode === m ? `linear-gradient(135deg, ${MODE_THEMES[m].accent}55, ${MODE_THEMES[m].accent2}33)` : undefined }}
            >
              <div style={{ fontSize: 24 }}>{iconize(MODE_THEMES[m].icon)}</div>
              <div className="small">{MODE_THEMES[m].label}</div>
            </motion.button>
          ))}
        </div>
        <div className="setrow">
          <div className="grow">
            <b><Ico e="🔒" /> Locked</b>
            <div className="tiny sub">New people have to knock and get let in</div>
          </div>
          <Toggle on={locked} onChange={setLocked} />
        </div>
        <button
          className="btn primary"
          disabled={!name.trim() || busy}
          onClick={async () => {
            setBusy(true)
            const { data, error } = await sb.rpc('zt_create_room', { p_name: name.trim(), p_emoji: emoji, p_mode: mode, p_dropin: true })
            if (error) {
              toast(error.message, '⚠️')
              setBusy(false)
              return
            }
            if (locked) await sb.from('zt_rooms').update({ locked: true }).eq('id', data.id)
            await loadRooms()
            confetti({ count: 60 })
            setBusy(false)
            setName('')
            onClose()
            window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: data.id }))
          }}
        >
          Create room
        </button>
      </div>
    </Sheet>
  )
}

const MODE_ORDER = ['workout', 'study', 'gaming', 'chill']

export default function Rooms() {
  const s = app.use()
  const set = settings.use()
  const watched = alerts.use((a) => a.rooms)
  const [create, setCreate] = useState(false)
  const [view, setView] = useState<'rooms' | 'groups'>('rooms')
  const [group, setGroup] = useState<string | null>(null)
  const [showHidden, setShowHidden] = useState(false)
  const setDetail = (id: string) => window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: id }))
  useEffect(() => {
    loadRooms()
  }, [])
  const count = (id: string) => Object.values(s.online).filter((o) => o.room === id).length
  const groupName = (id: string | null) => (id ? s.groups.find((g) => g.id === id) : null)
  const visible = s.rooms
    .filter((r) => !r.hidden)
    .sort((a, b) =>
      set.roomSort === 'name'
        ? a.name.localeCompare(b.name)
        : set.roomSort === 'mode'
          ? MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode) || a.name.localeCompare(b.name)
          : Number(b.pinned) - Number(a.pinned) || count(b.id) - count(a.id) || a.name.localeCompare(b.name)
    )
  const hidden = s.rooms.filter((r) => r.hidden)
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between">
        <h1>{view === 'rooms' ? 'Rooms' : 'Groups'}</h1>
        {view === 'rooms' && (
          <button className="btn primary" onClick={() => setCreate(true)}>
            <Ico e="✨" /> New
          </button>
        )}
      </div>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        <button className={view === 'rooms' ? 'on' : ''} onClick={() => setView('rooms')}><Ico e="🚪" /> My rooms {visible.length}</button>
        <button className={view === 'groups' ? 'on' : ''} onClick={() => setView('groups')}><Ico e="👥" /> Groups {s.groups.length}</button>
      </div>
      {view === 'groups' && <GroupsList onOpen={setGroup} />}
      {group && <GroupDetail groupId={group} onClose={() => setGroup(null)} />}
      {view === 'rooms' && s.rooms.length === 0 && (
        <div className="card empty">
          <div className="big"><Ico e="🚪" size={40} /></div>
          Nothing here yet, no cap. Rooms are private. You'll see one here when someone in your gang invites you, adds you through a group, or you join with a room code.
        </div>
      )}
      {view === 'rooms' && (
      <div className="grid2">
        {visible.map((r, i) => {
          const n = count(r.id)
          const th = MODE_THEMES[r.mode]
          return (
            <motion.div
              key={r.id}
              className="card tap"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              style={{ background: `linear-gradient(145deg, ${th.accent}33, var(--card) 60%)`, position: 'relative' }}
              onClick={() => setDetail(r.id)}
            >
              <div className="row">
                <div style={{ fontSize: 34 }}>{r.emoji}</div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b>{r.pinned && <><Ico e="📌" />{' '}</>}{r.name}</b>
                  <div className="small sub">
                    {iconize(th.icon)} {th.label} {r.locked && <>· <Ico e="🔒" /></>} · {r.role}
                    {groupName(r.group_id) && ` · ${groupName(r.group_id)!.emoji} ${groupName(r.group_id)!.name}`}
                  </div>
                </div>
                <button
                  className="iconbtn"
                  title={r.pinned ? 'Unpin' : 'Pin to top'}
                  aria-label={r.pinned ? 'Unpin' : 'Pin to top'}
                  onClick={(e) => {
                    e.stopPropagation()
                    setRoomFlag(r.id, 'pinned', !r.pinned)
                  }}
                >
                  <Ico e={r.pinned ? '📌' : '📍'} />
                </button>
                <button
                  className="iconbtn"
                  title={watched.includes(r.id) ? 'Alerts on' : 'Alert me when this opens'}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleAlert('rooms', r.id)
                    toast(watched.includes(r.id) ? 'Alerts off for ' + r.name : `You'll get an alert when ${r.name} opens`, '🔔')
                  }}
                >
                  <Ico e={watched.includes(r.id) ? '🔔' : '🔕'} />
                </button>
              </div>
              <div className="row between" style={{ marginTop: 12 }}>
                <span className="small">{n > 0 ? <><i className="dot live" style={{ display: 'inline-block', marginRight: 6 }} />{n} yapping</> : <span className="sub">Empty</span>}</span>
                <button
                  className="btn primary sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    openRoom(r)
                  }}
                >
                  {n > 0 ? 'Join' : 'Open'}
                </button>
              </div>
            </motion.div>
          )
        })}
      </div>
      )}
      {view === 'rooms' && hidden.length > 0 && (
        <div className="card">
          <button className="row between" style={{ width: '100%', background: 'none', color: 'inherit' }} onClick={() => setShowHidden(!showHidden)}>
            <b><Ico e="🙈" /> Hidden rooms ({hidden.length})</b>
            <span>{showHidden ? '▲' : '▼'}</span>
          </button>
          {showHidden &&
            hidden.map((r) => (
              <div key={r.id} className="setrow">
                <span className="grow">{r.emoji} {r.name}</span>
                <button className="btn sm" onClick={() => setRoomFlag(r.id, 'hidden', false)}>Show</button>
              </div>
            ))}
        </div>
      )}
      <CreateRoomSheet open={create} onClose={() => setCreate(false)} />
    </div>
  )
}

type Member = { user_id: string; role: string; banned: boolean; muted_until: string | null; zt_profiles: Profile }
type Ev = { id: number; title: string; starts_at: string; created_by: string }

export function RoomDetail({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const s = app.use()
  const room = s.rooms.find((r) => r.id === roomId)
  const [tab, setTab] = useState<'code' | 'invite' | 'people' | 'doors' | 'bots' | 'cmds' | 'calendar' | 'streaks' | 'settings' | 'log'>(() => {
    const t = sessionStorage.getItem('zeet:room-tab') // an inbox item can open a tab
    sessionStorage.removeItem('zeet:room-tab')
    return room?.review_of ? 'code' : t === 'bots' ? 'bots' : t === 'settings' && room && ['owner', 'admin'].includes(room.role) ? 'settings' : 'invite'
  })
  const [members, setMembers] = useState<Member[]>([])
  const [events, setEvents] = useState<Ev[]>([])
  const [rsvps, setRsvps] = useState<Record<number, Record<string, string>>>({})
  const [att, setAtt] = useState<{ user_id: string; seconds: number; day: string }[]>([])
  const [log, setLog] = useState<{ action: string; detail: string; created_at: string; actor_id: string; target_id: string }[]>([])
  const [evTitle, setEvTitle] = useState('')
  const [evAt, setEvAt] = useState('')
  const myRank = roleRank(room?.role)

  const load = async () => {
    const [m, e, a] = await Promise.all([
      sb.from('zt_room_members').select('user_id, role, banned, muted_until, zt_profiles(*)').eq('room_id', roomId),
      sb.from('zt_events').select('id,title,starts_at,created_by').eq('room_id', roomId).gte('starts_at', new Date(Date.now() - 86400e3).toISOString()).order('starts_at'),
      sb.from('zt_attendance').select('user_id,seconds,day').eq('room_id', roomId).gte('day', new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10))
    ])
    setMembers((m.data as unknown as Member[]) || [])
    setEvents((e.data as Ev[]) || [])
    setAtt(a.data || [])
    const ids = (e.data || []).map((x) => x.id)
    if (ids.length) {
      const { data } = await sb.from('zt_rsvps').select('event_id,user_id,answer').in('event_id', ids)
      const r: Record<number, Record<string, string>> = {}
      for (const x of data || []) (r[x.event_id] ||= {})[x.user_id] = x.answer
      setRsvps(r)
    }
    if (myRank >= 2) {
      const { data } = await sb.from('zt_mod_log').select('action,detail,created_at,actor_id,target_id').eq('room_id', roomId).order('created_at', { ascending: false }).limit(50)
      setLog(data || [])
    }
  }
  useEffect(() => {
    load()
  }, [roomId])

  if (!room) return null
  const link = `${APP_URL}/j/${room.code}`
  const name = (id: string) => members.find((m) => m.user_id === id)?.zt_profiles?.display_name || 'someone'
  const update = async (patch: Partial<Room>) => {
    const { error } = await sb.from('zt_rooms').update(patch).eq('id', room.id)
    if (error) toast(error.message, '⚠️')
    await loadRooms()
  }
  const mod = async (target: string, action: string, arg?: string) => {
    const { error } = await sb.rpc('zt_moderate', { p_room: room.id, p_target: target, p_action: action, p_arg: arg ?? null })
    if (error) toast(error.message, '⚠️')
    else toast('Done', '🛡️')
    load()
  }
  // streak board: total minutes in last 30 days + current streak per person
  const board = Object.values(
    att.reduce<Record<string, { id: string; secs: number; days: Set<string> }>>((acc, a) => {
      const x = (acc[a.user_id] ||= { id: a.user_id, secs: 0, days: new Set() })
      x.secs += a.seconds
      x.days.add(a.day)
      return acc
    }, {})
  )
    .map((x) => {
      let st = 0
      const d = new Date()
      if (!x.days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1)
      while (x.days.has(d.toISOString().slice(0, 10))) {
        st++
        d.setDate(d.getDate() - 1)
      }
      return { ...x, streak: st }
    })
    .sort((a, b) => b.secs - a.secs)

  // a bot review room is private: no invites or guest bots, a Code tab instead
  const review = !!room?.review_of
  const tabs: [typeof tab, string][] = review ? [
    ['code', '📄 Code'],
    ['people', '👥 People'],
    ['cmds', '⌨️ Commands'],
    ...(myRank >= 2 ? ([['log', '📜 Mod log']] as [typeof tab, string][]) : [])
  ] : [
    ['invite', '📨 Invite'],
    ['people', '👥 People'],
    ['doors', '🚪 Doors'],
    ['bots', '🤖 Bots'],
    ['cmds', '⌨️ Commands'],
    ['calendar', '📅 Plans'],
    ['streaks', '🔥 Streaks'],
    ...(myRank >= 3 ? ([['settings', '⚙️ Settings']] as [typeof tab, string][]) : []),
    ...(myRank >= 2 ? ([['log', '📜 Mod log']] as [typeof tab, string][]) : [])
  ]

  return (
    <Sheet open onClose={onClose} title={`${room.emoji} ${room.name}`}>
      <div className="tabs" style={{ marginBottom: 14 }}>
        {tabs.map(([id, l]) => (
          <button key={id} className={'chip' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>
            {iconize(l)}
          </button>
        ))}
      </div>

      {tab === 'invite' && (
        <div className="col center" style={{ alignItems: 'center' }}>
          <QR text={link} />
          <div className="code" style={{ fontSize: 30 }}>
            {room.code}
          </div>
          <div className="small sub">Scan, tap the link, or type the code to join</div>
          {(room.invite_expires_at || room.invite_max_uses) && (
            <div className="tiny sub">
              {room.invite_expires_at && `Invite expires ${new Date(room.invite_expires_at).toLocaleString()}. `}
              {room.invite_max_uses && `${room.invite_uses}/${room.invite_max_uses} uses.`}
            </div>
          )}
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            <button
              className="btn"
              onClick={() => {
                copyText(link, 'Link copied')
              }}
            >
              <Ico e="📋" /> Copy link
            </button>
            {'share' in navigator && (
              <button className="btn" onClick={() => navigator.share({ title: 'Join me on ZeeT', text: `Hang out in ${room.name} on ZeeT`, url: link }).catch(() => {})}>
                <Ico e="📤" /> Share
              </button>
            )}
            <button className="btn primary" onClick={() => { onClose(); openRoom(room) }}>
              Go in →
            </button>
          </div>
          {s.friends.filter((f) => f.status === 'accepted').length > 0 && (
            <div className="card" style={{ width: '100%', textAlign: 'left' }}>
              <b>Pull up with the gang</b>
              <div className="col" style={{ marginTop: 8, gap: 6 }}>
                {s.friends
                  .filter((f) => f.status === 'accepted')
                  .map((f) => (
                    <div key={f.profile.id} className="row">
                      <Avatar emoji={f.profile.avatar} color={f.profile.color} size={32} online={!!s.online[f.profile.id]} url={f.profile.avatar_url} flair={f.profile.flair} />
                      <span className="grow">{f.profile.display_name}</span>
                      {myRank >= 2 && !members.some((m) => m.user_id === f.profile.id) && (
                        <button
                          className="btn sm"
                          title="Add them straight to this room"
                          onClick={async () => {
                            const { error } = await sb.rpc('zt_invite_to_room', { p_room: room.id, p_user: f.profile.id })
                            if (error) return toast(error.message, '⚠️')
                            sendToUserLive(f.profile.id, 'added', { what: room.name })
                            toast(`${f.profile.display_name} can now see ${room.name}`, '➕')
                            load()
                          }}
                        >
                          <Ico e="➕" /> Add
                        </button>
                      )}
                      <button
                        className="btn sm"
                        onClick={async () => {
                          await sendToUserLive(f.profile.id, 'ring', { code: room.code, roomName: room.name })
                          sb.rpc('zt_push_ring', { p_to: f.profile.id, p_room_name: room.name, p_code: room.code }).then(() => {})
                          toast(`Ringing ${f.profile.display_name}…`, '📞')
                        }}
                      >
                        <Ico e="📞" /> Ring
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'people' && (
        <div className="col" style={{ gap: 8 }}>
          {members
            .sort((a, b) => roleRank(b.role) - roleRank(a.role))
            .map((m) => (
              <div key={m.user_id} className="card row" style={{ padding: 10, opacity: m.banned ? 0.5 : 1 }}>
                <Avatar emoji={m.zt_profiles?.avatar || '🙂'} color={m.zt_profiles?.color || '#888'} size={36} online={!!s.online[m.user_id]} url={m.zt_profiles?.avatar_url} flair={m.zt_profiles?.flair} uid={m.user_id} />
                <div className="grow">
                  <b>{m.zt_profiles && <Name p={m.zt_profiles} />}</b> <TitleTag flair={m.zt_profiles?.flair} />
                  <div className="tiny sub">
                    {m.role === 'owner' ? <><Ico e="👑" /> Owner</> : m.role === 'admin' ? <><Ico e="⭐" /> Admin</> : m.role === 'mod' ? <><Ico e="🛡️" /> Mod</> : 'Member'}
                    {m.banned && ' · banned'}
                    {m.muted_until && Date.parse(m.muted_until) > Date.now() && ' · muted'}
                  </div>
                </div>
                {m.user_id !== s.userId && !m.banned && !s.blocked.includes(m.user_id) && (
                  <button className="iconbtn" title="Message" aria-label={'Message ' + (m.zt_profiles?.display_name || '')} onClick={() => app.set((st) => ({ tab: 'chats', openDM: m.user_id, unread: { ...st.unread, [m.user_id]: 0 } }))}>
                    <Ico e="💬" />
                  </button>
                )}
                {m.user_id !== s.userId && myRank > roleRank(m.role) && myRank >= 2 && (
                  <select
                    className="in"
                    style={{ width: 'auto', padding: '6px 8px' }}
                    value=""
                    onChange={(e) => {
                      const v = e.target.value
                      if (v.startsWith('role:')) mod(m.user_id, 'role', v.slice(5))
                      else if (v === 'mute') mod(m.user_id, 'mute', '10')
                      else if (v) mod(m.user_id, v)
                    }}
                  >
                    <option value="">Actions…</option>
                    {myRank >= 3 && m.role !== 'admin' && myRank > 3 && <option value="role:admin">Make admin</option>}
                    {myRank >= 3 && m.role !== 'mod' && <option value="role:mod">Make mod</option>}
                    {myRank >= 3 && m.role !== 'member' && <option value="role:member">Make member</option>}
                    <option value="mute">Mute 10 min</option>
                    <option value="unmute">Unmute</option>
                    <option value="kick">Kick</option>
                    {m.banned ? <option value="unban">Unban</option> : <option value="ban">Ban</option>}
                  </select>
                )}
              </div>
            ))}
          <p className="tiny sub">Roles: <Ico e="👑" /> Owner can do everything · <Ico e="⭐" /> Admins change settings and pick mods · <Ico e="🛡️" /> Mods let people in, mute and kick.</p>
          <div className="card col" style={{ gap: 4 }}>
            <b>Just for me</b>
            <div className="setrow">
              <span className="grow"><Ico e="📌" /> Pin to top of my list</span>
              <Toggle on={room.pinned} onChange={(v) => setRoomFlag(room.id, 'pinned', v)} />
            </div>
            <div className="setrow">
              <span className="grow"><Ico e="🔔" /> Alerts from this room</span>
              <Toggle on={room.notify} onChange={(v) => setRoomFlag(room.id, 'notify', v)} />
            </div>
            <div className="setrow">
              <div className="grow">
                <Ico e="🙈" /> Hide from my list
                <div className="tiny sub">You stay a member. Unhide any time from the bottom of Rooms.</div>
              </div>
              <Toggle on={room.hidden} onChange={(v) => { setRoomFlag(room.id, 'hidden', v); if (v) onClose() }} />
            </div>
          </div>
          {room.role !== 'owner' && (
            <button
              className="btn danger"
              onClick={async () => {
                if (!confirm(`Leave ${room.name}? You'll need a new invite or code to get back in.`)) return
                await leaveRoom(room.id)
                onClose()
              }}
            >
              Leave room
            </button>
          )}
        </div>
      )}

      {tab === 'calendar' && (
        <div className="col">
          {events.length === 0 && <div className="sub small">No plans yet. Drop one and pull up with the gang.</div>}
          {events.map((e) => {
            const r = rsvps[e.id] || {}
            const mine = r[s.userId]
            return (
              <div key={e.id} className="card">
                <div className="row between">
                  <div>
                    <b>{e.title}</b>
                    <div className="small sub">{new Date(e.starts_at).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  {(e.created_by === s.userId || myRank >= 2) && (
                    <button className="iconbtn" onClick={async () => { await sb.from('zt_events').delete().eq('id', e.id); load() }}>
                      <Ico e="🗑️" />
                    </button>
                  )}
                </div>
                <div className="row" style={{ marginTop: 8 }}>
                  {(['yes', 'maybe', 'no'] as const).map((a) => (
                    <button
                      key={a}
                      className={'chip' + (mine === a ? ' on' : '')}
                      onClick={async () => {
                        await sb.from('zt_rsvps').upsert({ event_id: e.id, user_id: s.userId, answer: a })
                        load()
                      }}
                    >
                      {a === 'yes' ? <><Ico e="✅" /> Going</> : a === 'maybe' ? <><Ico e="🤔" /> Maybe</> : <><Ico e="❌" /> Can’t</>} {Object.values(r).filter((x) => x === a).length || ''}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
          <div className="card col">
            <b>Plan a hangout</b>
            <input className="in" placeholder="e.g. Chem study sesh" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} />
            <input className="in" type="datetime-local" value={evAt} onChange={(e) => setEvAt(e.target.value)} />
            <button
              className="btn primary"
              disabled={!evTitle.trim() || !evAt}
              onClick={async () => {
                const { error } = await sb.from('zt_events').insert({ room_id: room.id, title: evTitle.trim(), starts_at: new Date(evAt).toISOString(), created_by: s.userId })
                if (error) return toast(error.message, '⚠️')
                setEvTitle('')
                setEvAt('')
                load()
                toast('Locked in! Anyone with ZeeT open gets a reminder 10 min before.', '📅')
              }}
            >
              Add to calendar
            </button>
          </div>
        </div>
      )}

      {tab === 'streaks' && (
        <div className="col" style={{ gap: 8 }}>
          <div className="small sub">Last 30 days in this room</div>
          {board.length === 0 && <div className="sub">No time logged yet. Hang out to start a streak, lock in!</div>}
          {board.map((b, i) => {
            const m = members.find((x) => x.user_id === b.id)
            const max = board[0].secs || 1
            return (
              <div key={b.id} className="card row" style={{ padding: 10 }}>
                <div style={{ width: 26, textAlign: 'center', fontWeight: 900 }}>{['🥇', '🥈', '🥉'][i] ? <Ico e={['🥇', '🥈', '🥉'][i]} /> : i + 1}</div>
                <Avatar emoji={m?.zt_profiles?.avatar || '🙂'} color={m?.zt_profiles?.color || '#888'} size={32} url={m?.zt_profiles?.avatar_url} flair={m?.zt_profiles?.flair} />
                <div className="grow">
                  <div className="row between">
                    <b>{m?.zt_profiles?.display_name || 'Former member'}</b>
                    <span className="small">{Math.round(b.secs / 60)} min · <Ico e="🔥" />{b.streak}</span>
                  </div>
                  <div className="xpbar" style={{ background: 'var(--soft)', marginTop: 4 }}>
                    <motion.div style={{ background: 'var(--grad)' }} initial={{ width: 0 }} animate={{ width: (b.secs / max) * 100 + '%' }} transition={{ delay: i * 0.05, type: 'spring' }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {tab === 'settings' && <RoomSettings room={room} update={update} />}
      {tab === 'doors' && (
        <div className="col">
          <div className="small sub">Doors lead out of this room: to a website, another room or an activity. {myRank >= 3 ? 'You can add up to 12.' : 'The room owner and admins set them up.'}</div>
          <DoorStrip roomId={room.id} canEdit={myRank >= 3} />
        </div>
      )}
      {tab === 'code' && review && <ReviewRoomCode roomId={room.id} />}
      {tab === 'bots' && <RoomBots roomId={room.id} ownerId={room.owner_id} myRank={myRank} />}
      {tab === 'cmds' && <RoomCommands roomId={room.id} canEdit={myRank >= 2} />}

      {tab === 'log' && (
        <div className="col" style={{ gap: 6 }}>
          {log.length === 0 && <div className="sub">Nothing yet.</div>}
          {log.map((l, i) => (
            <div key={i} className="small row between">
              <span>
                <b>{name(l.actor_id)}</b> {l.action} <b>{name(l.target_id)}</b> {l.detail && `(${l.detail})`}
              </span>
              <span className="sub tiny">{timeAgo(l.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}

function RoomSettings({ room, update }: { room: MyRoom; update: (p: Partial<Room>) => Promise<void> }) {
  const [name, setName] = useState(room.name)
  const [emoji, setEmoji] = useState(room.emoji)
  const [rules, setRules] = useState(room.rules)
  const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
  const [deadline, setDeadline] = useState(toLocal(room.join_deadline))
  const [expires, setExpires] = useState(toLocal(room.invite_expires_at))
  const [maxUses, setMaxUses] = useState(room.invite_max_uses ? String(room.invite_max_uses) : '')
  return (
    <div className="col">
      {!room.group_id && <div className="setrow">
        <div className="grow">
          <div style={{ fontWeight: 700 }}>Show in ZeeT Chat when live</div>
          <div className="tiny sub">When 2 or more people are in the call, ZeeT Bot posts the room's name and how many are in it on our Discord, with a button anyone there can use to join. No names are shown. Off unless you turn it on. Locked rooms never show.</div>
        </div>
        <Toggle label="Show in ZeeT Chat when live" on={!!room.share_live} onChange={(v) => update({ share_live: v })} />
      </div>}
      <label className="small sub">Name</label>
      <div className="row">
        <input className="in grow" aria-label="Room name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={!name.trim() || name.trim() === room.name} onClick={() => update({ name: name.trim() }).then(() => toast('Room renamed', '✏️'))}>Save</button>
      </div>
      <label className="small sub">Icon</label>
      <div className="row wrap" style={{ gap: 6 }}>
        {ROOM_EMOJIS.map((e) => (
          <button key={e} className={'chip' + (emoji === e ? ' on' : '')} aria-label={'Use ' + e} onClick={() => { setEmoji(e); void update({ emoji: e }) }}>{e}</button>
        ))}
        <input className="in" aria-label="Your own room emoji" style={{ width: 64, textAlign: 'center' }} maxLength={4} value={emoji} onChange={(e) => setEmoji(e.target.value)} onBlur={() => emoji.trim() && emoji !== room.emoji && update({ emoji: emoji.trim() })} />
      </div>
      <div className="small sub">Mode</div>
      <div className="tabs">
        {(Object.keys(MODE_THEMES) as Room['mode'][]).map((m) => (
          <button key={m} className={'chip' + (room.mode === m ? ' on' : '')} onClick={() => update({ mode: m })}>
            {iconize(MODE_THEMES[m].icon)} {MODE_THEMES[m].label}
          </button>
        ))}
      </div>
      <div className="setrow">
        <div className="grow">
          <b><Ico e="🔒" /> Lock room</b>
          <div className="tiny sub">New people knock and wait to be let in</div>
        </div>
        <Toggle on={room.locked} onChange={(v) => update({ locked: v })} />
      </div>
      <div className="setrow">
        <div className="grow">
          <b><Ico e="⏰" /> Join deadline</b>
          <div className="tiny sub">After this time members can't join (mods still can)</div>
          <input className="in" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} style={{ marginTop: 6 }} />
        </div>
      </div>
      <div className="row">
        <button className="btn grow" onClick={() => update({ join_deadline: deadline ? new Date(deadline).toISOString() : null })}>Set deadline</button>
        <button className="btn" onClick={() => { setDeadline(''); update({ join_deadline: null }) }}>Clear</button>
        <button className="btn" onClick={() => { const d = new Date(Date.now() + 10 * 60000); setDeadline(toLocal(d.toISOString())); update({ join_deadline: d.toISOString() }) }}>+10 min</button>
      </div>
      <div className="sep" />
      <b><Ico e="📨" /> Invite limits</b>
      <label className="tiny sub">Invite code expires at</label>
      <input className="in" type="datetime-local" value={expires} onChange={(e) => setExpires(e.target.value)} />
      <label className="tiny sub">Max uses (blank = unlimited)</label>
      <input className="in" type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
      <div className="row">
        <button className="btn grow" onClick={() => update({ invite_expires_at: expires ? new Date(expires).toISOString() : null, invite_max_uses: maxUses ? Number(maxUses) : null, invite_uses: 0 })}>Save limits</button>
        <button
          className="btn"
          onClick={() => {
            const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('')
            update({ code, invite_uses: 0 })
            toast('New code made. Old links stop working.', '🔁')
          }}
        >
          New code
        </button>
      </div>
      <div className="sep" />
      <b><Ico e="📋" /> Room rules & agenda</b>
      <textarea className="in" rows={4} maxLength={600} placeholder="e.g. Cams on, mics off until break. Break at :50." value={rules} onChange={(e) => setRules(e.target.value)} />
      <button className="btn" onClick={() => update({ rules })}>Pin rules</button>
      {room.role === 'owner' && (
        <>
          <div className="sep" />
          <button
            className="btn danger"
            onClick={async () => {
              if (!confirm(`Delete ${room.name} for everyone? The chat, plans and invites go with it. This can't be undone.`)) return
              const { error } = await sb.from('zt_rooms').delete().eq('id', room.id)
              if (error) return toast(error.message, '⚠️')
              window.dispatchEvent(new CustomEvent('zeet:room-deleted', { detail: room.id }))
              toast(`${room.name} is gone`, '🗑️')
              await loadRooms()
            }}
          >
            Delete room
          </button>
        </>
      )}
    </div>
  )
}
