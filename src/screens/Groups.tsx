import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { app, toast, loadGroups, loadRooms, joinGroup, sendToUserLive } from '../lib/app'
import { sb, APP_URL, type Group, type Profile, type Room } from '../lib/supabase'
import { MODE_THEMES } from '../lib/theme'
import { Avatar, QR, Sheet, Toggle, confetti, Name, TitleTag, busyClick } from '../ui/kit'
import { Ico, iconize } from '../ui/icons'

const GROUP_EMOJIS = ['👥', '🏫', '🏋️', '🎮', '🎓', '🏀', '⚽', '🎸', '🧪', '🍕', '🌙', '🔥', '👑', '🐺', '🦄', '💜']

export function GroupsList({ onOpen }: { onOpen: (id: string) => void }) {
  const groups = app.use((s) => s.groups)
  const rooms = app.use((s) => s.rooms)
  const online = app.use((s) => s.online)
  const [create, setCreate] = useState(false)
  const [join, setJoin] = useState(false)
  const [code, setCode] = useState('')
  useEffect(() => {
    loadGroups()
  }, [])
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <button className="btn primary grow" onClick={() => setCreate(true)}><Ico e="✨" /> New group</button>
        <button className="btn grow" onClick={() => setJoin(true)}><Ico e="🔢" /> Join with code</button>
      </div>
      {groups.length === 0 && (
        <div className="card empty">
          <div className="big"><Ico e="👥" size={40} /></div>
          No groups yet, no cap. Groups hold your gang and their rooms. Admins choose which rooms each member can get into.
        </div>
      )}
      {groups.map((g, i) => {
        const gRooms = rooms.filter((r) => r.group_id === g.id)
        const live = gRooms.reduce((n, r) => n + Object.values(online).filter((o) => o.room === r.id).length, 0)
        return (
          <motion.div key={g.id} className="card tap row" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} onClick={() => onOpen(g.id)}>
            <div className="groupemoji">{g.emoji}</div>
            <div className="grow">
              <b>{g.name}</b>
              <div className="small sub">
                {g.role === 'owner' ? <><Ico e="👑" /> Owner</> : g.role === 'admin' ? <><Ico e="⭐" /> Admin</> : 'Member'} · {gRooms.length} room{gRooms.length === 1 ? '' : 's'} for you
                {g.locked && <> · <Ico e="🔒" /></>}
              </div>
            </div>
            {live > 0 && <span className="chip"><i className="dot live" style={{ display: 'inline-block', marginRight: 6 }} />{live}</span>}
          </motion.div>
        )
      })}
      <CreateGroupSheet open={create} onClose={() => setCreate(false)} onMade={onOpen} />
      <Sheet open={join} onClose={() => setJoin(false)} title="Join a group">
        <div className="col">
          <input className="in code" placeholder="GROUP CODE" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button
            className="btn primary"
            disabled={code.length < 7}
            onClick={async () => {
              const id = await joinGroup(code)
              if (id) {
                setJoin(false)
                setCode('')
                onOpen(id)
              }
            }}
          >
            Join
          </button>
        </div>
      </Sheet>
    </div>
  )
}

function CreateGroupSheet({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('👥')
  return (
    <Sheet open={open} onClose={onClose} title="New group">
      <div className="col">
        <input className="in" placeholder="Group name (e.g. The Squad)" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="tabs">
          {GROUP_EMOJIS.map((e) => (
            <button key={e} className={'chip' + (emoji === e ? ' on' : '')} style={{ fontSize: 20 }} onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
        <button
          className="btn primary"
          disabled={!name.trim()}
          onClick={busyClick(async () => {
            const { data, error } = await sb.rpc('zt_create_group', { p_name: name.trim(), p_emoji: emoji })
            if (error) return toast(error.message, '⚠️')
            confetti({ count: 60 })
            await loadGroups()
            setName('')
            onClose()
            onMade((data as Group).id)
          })}
        >
          Create group
        </button>
      </div>
    </Sheet>
  )
}

type GM = { user_id: string; role: string; banned: boolean; zt_profiles: Profile }
const rank = (r?: string) => (r === 'owner' ? 4 : r === 'admin' ? 3 : r === 'member' ? 1 : 0)

export function GroupDetail({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const s = app.use()
  const g = s.groups.find((x) => x.id === groupId)
  const [tab, setTab] = useState<'members' | 'rooms' | 'invite' | 'settings'>('members')
  const [members, setMembers] = useState<GM[]>([])
  const [gRooms, setGRooms] = useState<Room[]>([])
  const [access, setAccessState] = useState<Record<string, Set<string>>>({}) // user -> room ids
  // the latest value, so two quick toggles build on each other instead of on the same stale set
  const accessRef = useRef(access)
  const setAccess = (a: Record<string, Set<string>>) => {
    accessRef.current = a
    setAccessState(a)
  }
  const [editing, setEditing] = useState<string | null>(null)
  const me = rank(g?.role)
  const admin = me >= 3

  const load = async () => {
    const [m, r] = await Promise.all([
      sb.from('zt_group_members').select('user_id, role, banned, zt_profiles(*)').eq('group_id', groupId),
      sb.from('zt_rooms').select('*').eq('group_id', groupId).order('name')
    ])
    setMembers((m.data as unknown as GM[]) || [])
    const rooms = (r.data as Room[]) || []
    setGRooms(rooms)
    if (rooms.length) {
      const { data } = await sb.from('zt_room_members').select('room_id,user_id,banned').in('room_id', rooms.map((x) => x.id))
      const a: Record<string, Set<string>> = {}
      for (const x of data || []) if (!x.banned) (a[x.user_id] ||= new Set()).add(x.room_id)
      setAccess(a)
    } else setAccess({})
  }
  useEffect(() => {
    load()
  }, [groupId])
  if (!g) return null

  const link = `${APP_URL}/g/${g.code}`
  const nonMembers = s.friends.filter((f) => f.status === 'accepted' && !members.some((m) => m.user_id === f.profile.id))
  const myAttachable = s.rooms.filter((r) => !r.group_id && rank(r.role) >= 3)

  const setRoomAccess = async (uid: string, roomIds: string[]) => {
    const before = accessRef.current[uid] || new Set<string>()
    setAccess({ ...accessRef.current, [uid]: new Set(roomIds) })
    const { error } = await sb.rpc('zt_group_set_access', { p_group: g.id, p_user: uid, p_rooms: roomIds })
    if (error) {
      setAccess({ ...accessRef.current, [uid]: before })
      return toast(error.message, '⚠️')
    }
    const gained = roomIds.filter((id) => !before.has(id)).length
    sendToUserLive(uid, 'access', { what: g.name, gained })
    if (uid === s.userId) loadRooms()
  }
  const gmod = async (uid: string, action: string) => {
    const { error } = await sb.rpc('zt_group_moderate', { p_group: g.id, p_user: uid, p_action: action })
    if (error) return toast(error.message, '⚠️')
    toast('Done', '🛡️')
    load()
  }
  const updateRoom = async (id: string, patch: Partial<Room>) => {
    const { error } = await sb.from('zt_rooms').update(patch).eq('id', id)
    if (error) return toast(error.message, '⚠️')
    load()
    loadRooms()
  }

  const tabs: [typeof tab, string][] = [
    ['members', `👥 Members ${members.filter((m) => !m.banned).length}`],
    ['rooms', `🚪 Rooms ${gRooms.length}`],
    ['invite', '📨 Invite'],
    ...(admin ? ([['settings', '⚙️ Settings']] as [typeof tab, string][]) : [])
  ]

  return (
    <Sheet open onClose={onClose} title={`${g.emoji} ${g.name}`}>
      <div className="tabs" style={{ marginBottom: 14 }}>
        {tabs.map(([id, l]) => (
          <button key={id} className={'chip' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>
            {iconize(l)}
          </button>
        ))}
      </div>

      {tab === 'members' && (
        <div className="col" style={{ gap: 8 }}>
          {members
            .sort((a, b) => rank(b.role) - rank(a.role))
            .map((m) => {
              const p = m.zt_profiles
              const has = access[m.user_id] || new Set<string>()
              const canEdit = admin && (m.user_id === s.userId || me > rank(m.role))
              return (
                <div key={m.user_id} className="card" style={{ padding: 10, opacity: m.banned ? 0.5 : 1 }}>
                  <div className="row">
                    <Avatar emoji={p?.avatar || '🙂'} color={p?.color || '#888'} size={36} url={p?.avatar_url} flair={p?.flair} uid={m.user_id} online={!!s.online[m.user_id]} />
                    <div className="grow" style={{ minWidth: 0 }}>
                      <b>{p && <Name p={p} />}</b> <span className="tiny sub">@{p?.handle}</span>
                      <div className="tiny sub">
                        {m.role === 'owner' ? <><Ico e="👑" /> Owner</> : m.role === 'admin' ? <><Ico e="⭐" /> Admin</> : 'Member'}
                        {m.banned ? ' · banned' : ` · ${has.size}/${gRooms.length} rooms`}
                      </div>
                    </div>
                    {canEdit && !m.banned && gRooms.length > 0 && (
                      <button className="btn sm" onClick={() => setEditing(editing === m.user_id ? null : m.user_id)}>
                        <Ico e="🚪" /> Rooms
                      </button>
                    )}
                    {admin && m.user_id !== s.userId && me > rank(m.role) && (
                      <select className="in" style={{ width: 'auto', padding: '6px 8px' }} value="" onChange={(e) => e.target.value && gmod(m.user_id, e.target.value)}>
                        <option value="">⋯</option>
                        {me >= 4 && m.role !== 'admin' && <option value="admin">Make admin</option>}
                        {m.role === 'admin' && <option value="member">Make member</option>}
                        <option value="kick">Remove from group</option>
                        {!m.banned && <option value="ban">Ban</option>}
                      </select>
                    )}
                  </div>
                  {editing === m.user_id && (
                    <motion.div className="col" style={{ gap: 4, marginTop: 8 }} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                      <div className="tiny sub">Which rooms can {p?.display_name} be in? Ticked rooms show up in their list.</div>
                      {gRooms.map((r) => {
                        const on = has.has(r.id)
                        const locked = r.owner_id === m.user_id
                        return (
                          <label key={r.id} className="setrow" style={{ padding: '6px 0' }}>
                            <span className="grow">{r.emoji} {r.name} <span className="tiny sub">{iconize(MODE_THEMES[r.mode].icon)}</span></span>
                            <Toggle
                              on={on}
                              onChange={(v) => {
                                if (locked) return toast("That's their own room", '🙂')
                                const next = new Set(accessRef.current[m.user_id] || has)
                                if (v) next.add(r.id)
                                else next.delete(r.id)
                                setRoomAccess(m.user_id, [...next])
                              }}
                            />
                          </label>
                        )
                      })}
                      <div className="row">
                        <button className="chip" onClick={() => setRoomAccess(m.user_id, gRooms.map((r) => r.id))}>All rooms</button>
                        <button className="chip" onClick={() => setRoomAccess(m.user_id, gRooms.filter((r) => r.group_default).map((r) => r.id))}>Defaults only</button>
                      </div>
                    </motion.div>
                  )}
                </div>
              )
            })}
          {admin && nonMembers.length > 0 && (
            <div className="card">
              <b>Pull up with the gang: add them to {g.name}</b>
              <div className="col" style={{ gap: 6, marginTop: 8 }}>
                {nonMembers.map((f) => (
                  <div key={f.profile.id} className="row">
                    <Avatar emoji={f.profile.avatar} color={f.profile.color} size={30} url={f.profile.avatar_url} flair={f.profile.flair} />
                    <span className="grow">{f.profile.display_name}</span>
                    <button
                      className="btn sm"
                      onClick={async () => {
                        const { error } = await sb.rpc('zt_group_add', { p_group: g.id, p_user: f.profile.id })
                        if (error) return toast(error.message, '⚠️')
                        sendToUserLive(f.profile.id, 'added', { what: g.name })
                        toast(`Added ${f.profile.display_name}`, '➕')
                        load()
                      }}
                    >
                      <Ico e="➕" /> Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {g.role !== 'owner' && (
            <button
              className="btn danger"
              onClick={async () => {
                if (!confirm(`Leave ${g.name}? You'll keep rooms you were added to until you leave them.`)) return
                await sb.from('zt_group_members').delete().eq('group_id', g.id).eq('user_id', s.userId)
                await loadGroups()
                onClose()
              }}
            >
              Leave group
            </button>
          )}
        </div>
      )}

      {tab === 'rooms' && (
        <div className="col" style={{ gap: 8 }}>
          {gRooms.length === 0 && <div className="sub small">No rooms in this group yet.{admin && ' Attach one of yours below.'}</div>}
          {gRooms.map((r) => {
            const mine = s.rooms.find((x) => x.id === r.id)
            return (
              <div key={r.id} className="card row" style={{ padding: 10 }}>
                <span style={{ fontSize: 26 }}>{r.emoji}</span>
                <div className="grow">
                  <b>{r.name}</b>
                  <div className="tiny sub">
                    {iconize(MODE_THEMES[r.mode].icon)} {MODE_THEMES[r.mode].label} · {Object.values(access).filter((x) => x.has(r.id)).length} members
                    {r.group_default && <> · <Ico e="⭐" /> default</>}
                  </div>
                </div>
                {admin && mine && rank(mine.role) >= 3 && (
                  <>
                    <button className={'chip' + (r.group_default ? ' on' : '')} title="New members get this room automatically" onClick={() => updateRoom(r.id, { group_default: !r.group_default })}>
                      <Ico e="⭐" /> Default
                    </button>
                    <button className="iconbtn sm" title="Detach from group" onClick={() => confirm(`Detach ${r.name} from ${g.name}? Members keep access until removed.`) && updateRoom(r.id, { group_id: null, group_default: false })}>
                      <Ico e="✂️" />
                    </button>
                  </>
                )}
                {mine && (
                  <button className="btn primary sm" onClick={() => { onClose(); window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: mine })) }}>
                    Open
                  </button>
                )}
              </div>
            )
          })}
          {admin && myAttachable.length > 0 && (
            <div className="card">
              <b>Add one of your rooms to {g.name}</b>
              <div className="tiny sub">Then pick who can get in from the Members tab.</div>
              <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                {myAttachable.map((r) => (
                  <button key={r.id} className="chip" onClick={() => updateRoom(r.id, { group_id: g.id })}>
                    {r.emoji} {r.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'invite' && (
        <div className="col center" style={{ alignItems: 'center' }}>
          {g.locked && !admin ? (
            <div className="sub">This group is invite-only. Ask an admin to add people.</div>
          ) : (
            <>
              <QR text={link} />
              <div className="code" style={{ fontSize: 28 }}>{g.code}</div>
              <div className="small sub center">Anyone with this code joins {g.name} and gets its <Ico e="⭐" /> default rooms.{g.locked && ' (Locked: code joining is off.)'}</div>
              <div className="row wrap" style={{ justifyContent: 'center' }}>
                <button className="btn" onClick={() => { navigator.clipboard.writeText(link); toast('Link copied', '📋') }}><Ico e="📋" /> Copy link</button>
                {'share' in navigator && <button className="btn" onClick={() => navigator.share({ title: 'Join my ZeeT group', text: `Join ${g.name} on ZeeT`, url: link }).catch(() => {})}><Ico e="📤" /> Share</button>}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'settings' && admin && <GroupSettings g={g} onDeleted={onClose} />}
    </Sheet>
  )
}

function GroupSettings({ g, onDeleted }: { g: Group; onDeleted: () => void }) {
  const [name, setName] = useState(g.name)
  const up = async (patch: Partial<Group>) => {
    const { error } = await sb.from('zt_groups').update(patch).eq('id', g.id)
    if (error) toast(error.message, '⚠️')
    loadGroups()
  }
  return (
    <div className="col">
      <label className="small sub">Name</label>
      <div className="row">
        <input className="in grow" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <button className="btn" onClick={() => up({ name: name.trim() || g.name })}>Save</button>
      </div>
      <div className="tabs">
        {GROUP_EMOJIS.map((e) => (
          <button key={e} className={'chip' + (g.emoji === e ? ' on' : '')} style={{ fontSize: 20 }} onClick={() => up({ emoji: e })}>
            {e}
          </button>
        ))}
      </div>
      <div className="setrow">
        <div className="grow">
          <b><Ico e="🔒" /> Invite-only</b>
          <div className="tiny sub">Turn off joining by code. Admins can still add gang members directly.</div>
        </div>
        <Toggle on={g.locked} onChange={(v) => up({ locked: v })} />
      </div>
      {g.role === 'owner' && (
        <button
          className="btn danger"
          onClick={async () => {
            if (!confirm(`Delete ${g.name}? Rooms stay, but they leave the group.`)) return
            await sb.from('zt_groups').delete().eq('id', g.id)
            await Promise.all([loadGroups(), loadRooms()])
            onDeleted()
          }}
        >
          Delete group
        </button>
      )}
    </div>
  )
}
