import type { RealtimeChannel } from '@supabase/supabase-js'
import { sb, privateChannel, roleRank, type Profile, type Room, type Group } from './supabase'
import { createStore } from './store'
import { loadRoles, loadConfig } from './roles'
import { loadBadges, startHeartbeat } from './badges'
import { loadShopLive } from './shop'
import { db, owner, saveMsg, addMsg, uid, purgeExpired, type LocalMsg } from './db'
import { sfx, vibrate } from './sounds'
import { startBackup, chatDeleted } from './backup'
import { settings } from './settings'
import { checkAlerts } from './alerts'
import { gotPing, gotPong } from './ping'

export type Tab = 'home' | 'feed' | 'rooms' | 'chats' | 'board' | 'friends' | 'settings' | 'progress' | 'shop' | 'admin'
export type FriendRow = { profile: Profile; status: 'pending' | 'accepted'; incoming: boolean }
export type Online = { uid: string; room?: string | null; roomName?: string | null; mode?: string | null; at: number }
export type Toast = { id: string; text: string; icon?: string; action?: { label: string; run: () => void } }
export type MyRoom = Room & { role: string; hidden: boolean; pinned: boolean; notify: boolean }

export const app = createStore({
  ready: false,
  userId: '' as string,
  me: null as Profile | null,
  tab: 'home' as Tab,
  friends: [] as FriendRow[],
  online: {} as Record<string, Online>,
  rooms: [] as MyRoom[],
  groups: [] as Group[],
  checkin: null as null | { streak: number; bonus: number; xp?: number; mult: number; new: boolean },
  activeRoom: null as Room | null,
  openDM: null as string | null,
  unread: {} as Record<string, number>,
  toasts: [] as Toast[],
  locked: false,
  blocked: [] as string[],
  installPrompt: null as null | { prompt: () => Promise<void> },
  pendingJoin: null as string | null,
  pendingFriend: null as string | null,
  pendingGroup: null as string | null,
  typing: {} as Record<string, number> // friend id -> typing until (ms)
})

export function toast(text: string, icon?: string, action?: Toast['action']) {
  const t = { id: uid(), text, icon, action }
  app.set((s) => ({ toasts: [...s.toasts, t] }))
  setTimeout(() => app.set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), action ? 7000 : 3500)
}

/** copy text without ever crashing: clipboard → old-style copy → show it so they can copy by hand
 *  (in-app browsers like Snapchat/Instagram and plain http block the clipboard) */
export async function copyText(text: string, done = 'Copied') {
  try {
    await navigator.clipboard.writeText(text)
    toast(done, '📋')
    return true
  } catch { /* blocked: try the old way */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    if (ok) { toast(done, '📋'); return true }
  } catch { /* still blocked */ }
  window.prompt("Your phone blocked copying. Press and hold to copy it:", text)
  return false
}

export function go(tab: Tab) {
  app.set({ tab, openDM: tab === 'chats' ? app.get().openDM : null })
}

// ---------- auth + profile ----------
export async function boot() {
  let { data } = await sb.auth.getSession()
  if (!data.session) {
    const r = await sb.auth.signInAnonymously()
    if (r.error) throw r.error
    data = { session: r.data.session! }
  }
  const userId = data.session!.user.id
  app.set({ userId })
  owner.id = userId
  // roles + app settings are tiny and needed for badges, the admin tab and the welcome screen
  await Promise.all([loadRoles(), loadConfig()]).catch(() => {})
  loadBadges().catch(() => {})
  loadShopLive().catch(() => {})
  const { data: me } = await sb.from('zt_profiles').select('*').eq('id', userId).maybeSingle()
  app.set({ me: me as Profile | null, ready: true })
  if (me) await afterProfile()
}

export async function createProfile(p: { handle: string; display_name: string; avatar: string; color: string; birthday?: string | null }, acceptedTerms?: string) {
  // test scripts carry a pass so they never use up a private-beta spot
  const pass = localStorage.getItem('zeet:beta-pass')
  if (pass) await sb.rpc('zt_beta_pass', { p_code: pass })
  const { data, error } = await sb.from('zt_profiles').insert({ id: app.get().userId, ...p }).select().single()
  if (error) throw error
  const me = data as Profile
  // they ticked the box during sign-up: record it before showing the app
  if (acceptedTerms) {
    const r = await sb.rpc('zt_accept_terms', { p_version: acceptedTerms })
    if (!r.error) me.terms_version = acceptedTerms
  }
  localStorage.setItem('zeet:tour-pending', '1') // the Tour component picks this up
  app.set({ me })
  await afterProfile()
}

export async function updateProfile(p: Partial<Profile>) {
  const { data, error } = await sb.from('zt_profiles').update(p).eq('id', app.get().userId).select().single()
  if (error) {
    toast(error.message, '⚠️')
    return
  }
  app.set({ me: data as Profile })
  if ('ghost' in p) trackLobby()
}

export async function refreshMe() {
  const { data } = await sb.from('zt_profiles').select('*').eq('id', app.get().userId).maybeSingle()
  if (data) app.set({ me: data as Profile })
}

/** daily check-in: keeps the streak alive and pays the bonus once a day */
async function dailyCheckin() {
  const { data, error } = await sb.rpc('zt_checkin')
  if (error || !data) return
  app.set({ checkin: data })
  if (data.new) {
    await refreshMe()
    const s = data.streak as number
    toast(s > 1 ? `🔥 ${s} day streak, locked in! +${data.bonus} aura${data.mult > 1 ? ` · ${data.mult}× XP` : ''}` : `W return! +${data.bonus} aura`, '🎁')
    if ([7, 14, 30, 60, 100, 365].includes(s)) window.dispatchEvent(new CustomEvent('zeet:milestone', { detail: s }))
  }
}

/** slow mode: 5 messages in 8 seconds is fine; more than that and you wait a few seconds (the server also refuses 10 in 10s).
 *  Returns true when the message can go; otherwise shows how long to wait. */
const sentAt: number[] = []
let coolUntil = 0
export function canSend() {
  const now = Date.now()
  if (now < coolUntil) {
    toast(`Slow down, you can send again in ${Math.ceil((coolUntil - now) / 1000)}s`, '🧊')
    return false
  }
  while (sentAt.length && now - sentAt[0] > 8000) sentAt.shift()
  if (sentAt.length >= 5) {
    coolUntil = now + 5000
    toast('Slow down, you can send again in 5s', '🧊')
    return false
  }
  sentAt.push(now)
  return true
}

/** 1 XP per message (server caps it at 30/day) */
let chatXpT = 0
export function chatXp() {
  const now = Date.now()
  if (now - chatXpT < 1500) return
  chatXpT = now
  sb.rpc('zt_chat_xp').then(() => {})
}

let profileChan: RealtimeChannel | null = null
let watchedIds = ''
let profileTimer: number | undefined
/** Listen for profile changes of me + my friends only (not every user in ZeeT). */
function watchProfiles() {
  const me = app.get().userId
  if (!me) return
  const ids = [me, ...app.get().friends.map((f) => f.profile.id)].sort().slice(0, 100)
  const key = ids.join(',')
  if (key === watchedIds && profileChan) return
  watchedIds = key
  if (profileChan) sb.removeChannel(profileChan)
  profileChan = sb
    .channel('zt-profiles-' + me)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'zt_profiles', filter: 'id=in.(' + key + ')' }, (p) => {
      const id = (p.new as Profile).id
      if (id === app.get().userId) {
        // my own points / XP / flair changed on the server: show it right away
        const cur = app.get().me
        if (cur) app.set({ me: { ...cur, ...(p.new as Profile) } })
        return
      }
      if (!app.get().friends.some((f) => f.profile.id === id)) return
      clearTimeout(profileTimer)
      profileTimer = window.setTimeout(loadFriends, 800)
    })
    .subscribe()
}

let started = false
async function afterProfile() {
  if (started) return
  started = true
  startHeartbeat()
  await Promise.all([loadFriends(), loadRooms(), loadBlocks(), loadGroups()])
  dailyCheckin()
  await joinLobby()
  await joinUserChannel()
  // my own and my friends' profile changes (now playing, status, points) arrive live
  watchProfiles()
  await pullMail()
  startBackup()
  // catch up on messages whose live ping was missed while the app slept or was offline
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pullMail()
  })
  window.addEventListener('online', () => pullMail())
  purgeExpired()
  setInterval(purgeExpired, 30000)
  // last_seen is kept fresh by the zt_heartbeat RPC, which skips it in ghost mode
}

// ---------- friends ----------
export async function loadFriends() {
  const me = app.get().userId
  const { data } = await sb.from('zt_friends').select('from_id,to_id,status')
  const rows = data || []
  const ids = rows.map((r) => (r.from_id === me ? r.to_id : r.from_id))
  if (!ids.length) {
    app.set({ friends: [] })
    if (started) watchProfiles()
    return
  }
  const { data: profs } = await sb.from('zt_profiles').select('*').in('id', ids)
  const byId = Object.fromEntries((profs || []).map((p) => [p.id, p]))
  app.set({
    friends: rows
      .map((r) => ({ profile: byId[r.from_id === me ? r.to_id : r.from_id] as Profile, status: r.status as 'pending' | 'accepted', incoming: r.to_id === me }))
      .filter((f) => f.profile)
  })
  if (started) watchProfiles()
}
export async function addFriend(code: string) {
  const { data, error } = await sb.rpc('zt_add_friend', { p_code: code })
  if (error) return toast(error.message, '⚠️')
  if (!data.ok) return toast(data.reason, '🤔')
  toast(data.status === 'accepted' ? `${data.name} is in your gang now, bet!` : `Gang request sent to ${data.name}`, '🤝')
  await loadFriends()
  const f = app.get().friends.find((x) => x.profile.display_name === data.name)
  if (f) sendToUserLive(f.profile.id, 'friend', {})
}
export async function acceptFriend(id: string) {
  await sb.from('zt_friends').update({ status: 'accepted' }).eq('from_id', id).eq('to_id', app.get().userId)
  await loadFriends()
  sendToUserLive(id, 'friend', {})
  // a little welcome line at the top of the new DM (both of you get it)
  sendDM(id, { text: "🤝 You're in each other's gang now. Say wsg!", kind: 'system' }).catch(() => {})
}
export async function removeFriend(id: string) {
  const me = app.get().userId
  await sb.from('zt_friends').delete().or(`and(from_id.eq.${me},to_id.eq.${id}),and(from_id.eq.${id},to_id.eq.${me})`)
  await loadFriends()
}
export async function loadBlocks() {
  const { data } = await sb.from('zt_blocks').select('blocked_id')
  app.set({ blocked: (data || []).map((r) => r.blocked_id) })
}
export async function blockUser(id: string) {
  await sb.from('zt_blocks').insert({ user_id: app.get().userId, blocked_id: id })
  await removeFriend(id)
  await loadBlocks()
  toast('Blocked', '🚫')
}
export async function unblockUser(id: string) {
  await sb.from('zt_blocks').delete().eq('user_id', app.get().userId).eq('blocked_id', id)
  await loadBlocks()
}
export async function report(targetId: string | null, reason: string, roomId?: string) {
  const { error } = await sb.rpc('zt_open_ticket', { p_kind: 'report', p_subject: 'Report: ' + reason.slice(0, 100), p_body: reason, p_target: targetId, p_evidence: roomId ? { room_id: roomId } : null })
  if (error) return toast(error.message, '⚠️')
  toast('Report sent. Thanks for keeping ZeeT safe. Follow it in Settings → Support.', '🛡️')
}

// ---------- rooms ----------
export async function loadRooms() {
  const { data } = await sb.from('zt_room_members').select('role, banned, hidden, pinned, notify, zt_rooms(*)').eq('user_id', app.get().userId)
  const rooms: MyRoom[] = (data || [])
    .filter((r: any) => r.zt_rooms && !r.banned && !r.zt_rooms.is_call)
    .map((r: any) => ({ ...(r.zt_rooms as Room), role: r.role as string, hidden: !!r.hidden, pinned: !!r.pinned, notify: r.notify !== false }))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name))
  app.set({ rooms })
}
/** my own per-room flags: hide from my list, pin to top, mute alerts */
export async function setRoomFlag(roomId: string, flag: 'hidden' | 'pinned' | 'notify', value: boolean) {
  app.set((s) => ({ rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, [flag]: value } : r)) }))
  const { error } = await sb.from('zt_room_members').update({ [flag]: value }).eq('room_id', roomId).eq('user_id', app.get().userId)
  if (error) toast(error.message, '⚠️')
  loadRooms()
}
export async function leaveRoom(roomId: string) {
  const { error } = await sb.from('zt_room_members').delete().eq('room_id', roomId).eq('user_id', app.get().userId)
  if (error) return toast(error.message, '⚠️')
  toast('You left the room', '👋')
  loadRooms()
}

// ---------- groups ----------
export async function loadGroups() {
  const { data } = await sb.from('zt_group_members').select('role, banned, zt_groups(*)').eq('user_id', app.get().userId)
  const groups = (data || [])
    .filter((r: any) => r.zt_groups && !r.banned)
    .map((r: any) => ({ ...(r.zt_groups as Group), role: r.role as string }))
    .sort((a, b) => a.name.localeCompare(b.name))
  app.set({ groups })
}
export async function joinGroup(code: string) {
  const { data, error } = await sb.rpc('zt_join_group', { p_code: code })
  if (error) return toast(error.message, '⚠️'), null
  if (!data.ok) return toast(data.reason, '🤔'), null
  toast(`You're in ${data.name}!`, '👥')
  await Promise.all([loadGroups(), loadRooms()])
  return data.group_id as string
}

// ---------- lobby presence (who's online / in a room) ----------
let lobby: RealtimeChannel | null = null
let firstSync = true
let lobbyState: Omit<Online, 'uid' | 'at'> = { room: null, roomName: null, mode: null }
async function joinLobby() {
  lobby = await privateChannel('zt-lobby', { presence: { key: app.get().userId } })
  lobby.on('presence', { event: 'sync' }, () => {
    const st = lobby!.presenceState() as Record<string, Online[]>
    const online: Record<string, Online> = {}
    for (const [k, v] of Object.entries(st)) online[k] = v[v.length - 1]
    const prev = app.get().online
    if (settings.get().notifyFriends) {
      checkAlerts(
        prev,
        online,
        {
          person: (id) => app.get().friends.find((f) => f.profile.id === id)?.profile.display_name,
          room: (id) => app.get().rooms.find((r) => r.id === id)?.name
        },
        (text, icon, roomId) => {
          const r = roomId && app.get().rooms.find((x) => x.id === roomId)
          if (r && (app.get().activeRoom?.id === r.id || !r.notify)) return
          toast(text, icon, r ? { label: 'Join', run: () => app.set({ pendingJoin: r.code }) } : undefined)
        },
        firstSync
      )
    }
    firstSync = false
    app.set({ online })
  })
  // someone knocked on a locked room: mods + up get a "let in" toast
  lobby.on('broadcast', { event: 'knock' }, async ({ payload }) => {
    const r = app.get().rooms.find((x) => x.id === payload.room)
    if (!r || roleRank(r.role) < 2) return
    sfx('knock')
    vibrate([60, 60, 60])
    const { data } = await sb.from('zt_knocks').select('id,status').eq('room_id', r.id).eq('status', 'pending').order('created_at', { ascending: false }).limit(1)
    const k = data?.[0]
    if (!k) return
    toast(`${payload.avatar || '🚪'} ${payload.name} is knocking on ${r.name}`, '🚪', {
      label: 'Let in',
      run: async () => {
        await sb.rpc('zt_answer_knock', { p_knock: k.id, p_approve: true })
        toast('Let in, bet!', '✅')
      }
    })
    window.dispatchEvent(new CustomEvent('zeet:knock', { detail: { room: r.id } }))
  })
  lobby.subscribe((s) => {
    if (s === 'SUBSCRIBED') trackLobby()
  })
}
export function lobbyBroadcast(event: string, payload: Record<string, unknown>) {
  lobby?.send({ type: 'broadcast', event, payload })
}
export function setLobbyRoom(room: Room | null) {
  lobbyState = { room: room?.id ?? null, roomName: room?.name ?? null, mode: room?.mode ?? null }
  trackLobby()
}
function trackLobby() {
  if (!lobby) return
  if (app.get().me?.ghost) lobby.untrack()
  else lobby.track({ uid: app.get().userId, ...lobbyState, at: Date.now() })
}

// ---------- personal channel: nudges, DM pings, rings ----------
let myChan: RealtimeChannel | null = null
async function joinUserChannel() {
  myChan = await privateChannel('zt-user-' + app.get().userId)
  myChan
    .on('broadcast', { event: 'mail' }, () => pullMail())
    .on('broadcast', { event: 'ping' }, ({ payload }) => gotPing(payload))
    .on('broadcast', { event: 'pong' }, ({ payload }) => gotPong(payload))
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (app.get().blocked.includes(payload.from)) return
      app.set((s) => ({ typing: { ...s.typing, [payload.from]: Date.now() + 4000 } }))
      setTimeout(() => app.set((s) => ({ typing: { ...s.typing } })), 4100)
    })
    .on('broadcast', { event: 'friend' }, () => {
      loadFriends()
      sfx('message')
    })
    .on('broadcast', { event: 'ticket' }, ({ payload }) => {
      window.dispatchEvent(new CustomEvent('zeet:ticket', { detail: payload }))
      sfx('message')
      toast('Staff replied to your support ticket (Settings → Support)', '🛟')
    })
    .on('broadcast', { event: 'vibe' }, ({ payload }) => {
      if (app.get().blocked.includes(payload.from)) return
      sfx('message')
      toast(payload.t === 'like' ? `${payload.name} hearted your vibe` : `${payload.name} replied: ${payload.text}`, payload.t === 'like' ? '❤️' : '💬')
      window.dispatchEvent(new CustomEvent('zeet:vibes'))
    })
    .on('broadcast', { event: 'call' }, ({ payload }) => {
      if (app.get().blocked.includes(payload.from)) return
      window.dispatchEvent(new CustomEvent('zeet:call', { detail: payload }))
    })
    .on('broadcast', { event: 'nudge' }, ({ payload }) => {
      if (app.get().blocked.includes(payload.from)) return
      sfx('nudge')
      vibrate([80, 40, 80, 40, 160])
      document.body.classList.add('shake')
      setTimeout(() => document.body.classList.remove('shake'), 700)
      toast(`${payload.name} nudged you`, '👉')
    })
    .on('broadcast', { event: 'ring' }, ({ payload }) => {
      if (app.get().blocked.includes(payload.from)) return
      sfx('knock')
      vibrate([200, 100, 200])
      toast(`${payload.name} wants you in ${payload.roomName}`, '📞', { label: 'Join', run: () => app.set({ pendingJoin: payload.code }) })
    })
    .on('broadcast', { event: 'gift' }, ({ payload }) => {
      if (app.get().blocked.includes(payload.from)) return
      sfx('done')
      vibrate([40, 30, 40, 30, 120])
      refreshMe()
      window.dispatchEvent(new CustomEvent('zeet:gift', { detail: payload }))
      toast(`${payload.name} sent you ${payload.emoji} ${payload.giftName}${payload.note ? ` · "${payload.note}"` : ''}`, '🎁', { label: 'View', run: () => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: app.get().userId })) })
    })
    .on('broadcast', { event: 'access' }, ({ payload }) => {
      loadRooms()
      if (payload.gained > 0) toast(`${payload.name} gave you ${payload.gained} new room${payload.gained > 1 ? 's' : ''} in ${payload.what}`, '🚪')
    })
    .on('broadcast', { event: 'added' }, ({ payload }) => {
      loadRooms()
      loadGroups()
      toast(`${payload.name} added you to ${payload.what}`, '➕')
    })
    .on('broadcast', { event: 'game' }, ({ payload }) => {
      sfx('message')
      vibrate([60, 40, 60])
      toast(`${payload.title}: ${payload.body}`, '🎮')
    })
    .on('broadcast', { event: 'bot' }, ({ payload }) => {
      sfx('done')
      vibrate([100, 60, 100])
      toast(`${payload.title}: ${payload.body}`, '⏰')
    })
    .on('broadcast', { event: 'kicked' }, ({ payload }) => {
      window.dispatchEvent(new CustomEvent('zeet:kicked', { detail: payload }))
    })
    .subscribe((status) => {
      // (re)connected: anything sent while we were away is waiting in the mailbox
      if (status === 'SUBSCRIBED') pullMail()
    })
}

const userChans = new Map<string, RealtimeChannel>()
/** Send a broadcast to a friend's personal channel (keeps a small pool of joined channels). */
export async function sendToUserLive(userId: string, event: string, payload: Record<string, unknown>) {
  let ch = userChans.get(userId)
  if (!ch) {
    ch = await privateChannel('zt-user-' + userId)
    userChans.set(userId, ch)
    await new Promise<void>((res) => {
      const t = setTimeout(res, 4000)
      ch!.subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          clearTimeout(t)
          res()
        }
      })
    })
  }
  const me = app.get().me
  await ch.send({ type: 'broadcast', event, payload: { from: app.get().userId, name: me?.display_name, ...payload } })
}

// ---------- DMs (device-stored, relayed through zt_mailbox) ----------
export async function sendDM(to: string, m: Pick<LocalMsg, 'text' | 'kind' | 'data' | 'poll' | 'game'> & { ttl?: number }) {
  if (!canSend()) return
  const me = app.get()
  const msg: LocalMsg = { id: uid(), thread: 'dm:' + to, from: me.userId, text: m.text, kind: m.kind, data: m.data, poll: m.poll, game: m.game, ts: Date.now(), ttl: m.ttl, mine: true }
  if (m.ttl) msg.expiresAt = Date.now() + m.ttl * 1000
  await saveMsg(msg)
  const { error } = await sb.from('zt_mailbox').insert({ to_id: to, from_id: me.userId, payload: { id: msg.id, text: m.text, kind: m.kind, data: m.data, poll: m.poll, game: m.game, ts: msg.ts, ttl: m.ttl } })
  if (error) {
    await db.msgs.delete(msg.id)
    const rls = /row-level security/.test(error.message)
    toast(rls && (me.me?.muted_until || me.me?.timeout_until || me.me?.banned_at) ? "You can't send messages right now" : rls ? "Can't message them. They only take DMs from their gang" : 'Could not send: ' + error.message, '⚠️')
  } else {
    sendToUserLive(to, 'mail', {})
    chatXp()
  }
  window.dispatchEvent(new CustomEvent('zeet:msgs'))
}
/** small DM signals (reactions, poll votes, read receipts) travel through the mailbox so they arrive even when the friend was offline */
type Signal = { kind: 'react'; target: string; emoji: string | null } | { kind: 'vote'; target: string; choice: number } | { kind: 'read'; upTo: number }
export async function sendSignal(to: string, sig: Signal) {
  const { error } = await sb.from('zt_mailbox').insert({ to_id: to, from_id: app.get().userId, payload: { ...sig, signal: true } })
  if (!error) sendToUserLive(to, 'mail', {})
}
/** apply a reaction / vote locally (my own) and send it to the friend */
export async function reactTo(friendId: string, msgId: string, emoji: string | null) {
  await applySignal(app.get().userId, 'dm:' + friendId, { kind: 'react', target: msgId, emoji })
  await sendSignal(friendId, { kind: 'react', target: msgId, emoji })
}
export async function votePoll(friendId: string, msgId: string, choice: number) {
  await applySignal(app.get().userId, 'dm:' + friendId, { kind: 'vote', target: msgId, choice })
  await sendSignal(friendId, { kind: 'vote', target: msgId, choice })
}
let lastRead: Record<string, number> = {}
/** tell a friend I've read their messages up to now (only if read receipts are on) */
export async function markRead(friendId: string, upTo: number) {
  if (!settings.get().readReceipts || (lastRead[friendId] || 0) >= upTo) return
  lastRead[friendId] = upTo
  await sendSignal(friendId, { kind: 'read', upTo })
}
const lastTyping: Record<string, number> = {}
export function sendTyping(friendId: string) {
  if (Date.now() - (lastTyping[friendId] || 0) < 2500) return
  lastTyping[friendId] = Date.now()
  sendToUserLive(friendId, 'typing', {}).catch(() => {})
}
async function applySignal(from: string, thread: string, sig: Signal) {
  if (sig.kind === 'read') {
    await db.msgs.where('thread').equals(thread).filter((m) => !!m.mine && m.ts <= sig.upTo && !m.readAt).modify({ readAt: Date.now() })
    return
  }
  const m = await db.msgs.get(sig.target)
  if (!m || m.thread !== thread) return
  if (sig.kind === 'react') {
    // a reaction must be a short emoji, not a hidden message
    if (sig.emoji && (typeof sig.emoji !== 'string' || sig.emoji.length > 16 || /\p{L}/u.test(sig.emoji) || !/\p{Extended_Pictographic}/u.test(sig.emoji))) return
    const r = { ...(m.reactions || {}) }
    if (sig.emoji) r[from] = sig.emoji
    else delete r[from]
    await db.msgs.update(m.id, { reactions: r })
  } else if (sig.kind === 'vote' && m.poll && sig.choice >= 0 && sig.choice < m.poll.options.length) {
    await db.msgs.update(m.id, { poll: { ...m.poll, votes: { ...m.poll.votes, [from]: sig.choice } } })
  }
  window.dispatchEvent(new CustomEvent('zeet:msgs'))
}

let pulling = false
let pullAgain = false
/** Fetch new DMs. A ping that arrives while a pull is running triggers one more pull afterwards. */
/** a game card from someone else: keep only plain short strings, so a bad one can't break the chat */
/** the extra parts of a ZeeTScript card (buttons, menu, form, fields, look), trimmed to safe sizes */
function cleanZts(z: any) {
  if (!z || typeof z !== 'object' || typeof z.o !== 'string' || !/^[0-9a-f-]{36}$/.test(z.o)) return undefined
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')
  const out: any = { o: z.o }
  if (Array.isArray(z.b) && z.b.length) out.b = z.b.slice(0, 5).map((b: any) => ({ label: s(b?.label, 40), style: ['purple', 'green', 'red', 'gray', 'blue'].includes(b?.style) ? b.style : 'purple', file: s(b?.file, 24), data: s(b?.data, 100) }))
  if (z.m && typeof z.m === 'object') out.m = { placeholder: s(z.m.placeholder, 60), options: Array.isArray(z.m.options) ? z.m.options.slice(0, 25).map((x: unknown) => s(x, 60)) : [], file: s(z.m.file, 24) }
  if (z.a && typeof z.a === 'object') out.a = { question: s(z.a.question, 100), label: s(z.a.label, 30), file: s(z.a.file, 24) }
  if (Array.isArray(z.f) && z.f.length) out.f = z.f.slice(0, 8).map((f: any) => ({ name: s(f?.name, 40), value: s(f?.value, 200) }))
  if (typeof z.c === 'string' && /^#[0-9a-f]{6}$/i.test(z.c)) out.c = z.c
  if (typeof z.t === 'string' && /^[a-z]{2,12}$/.test(z.t)) out.t = z.t
  if (z.ft) out.ft = s(z.ft, 120)
  return out
}
export function cleanCard(g: any): LocalMsg['game'] {
  if (!g || typeof g !== 'object') return undefined
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined)
  const c = g.check && typeof g.check === 'object' ? g.check : null
  const check = c && typeof c.k === 'string' && /^[0-9a-f]{20}$/.test(c.h) && typeof c.s === 'string'
    ? { k: c.k.slice(0, 12), h: c.h, s: c.s.slice(0, 16), done: c.done === true || undefined, o: Array.isArray(c.o) ? c.o.slice(0, 4).map((x: unknown) => String(x).slice(0, 60)) : undefined }
    : undefined
  return { title: s(g.title, 80) || '', text: s(g.text, 1500) || '', zts: cleanZts(g.zts), icon: s(g.icon, 24), bot: s(g.bot, 24), face: s(g.face, 16), byName: s(g.byName, 60), log: Number.isSafeInteger(g.log) ? g.log : undefined, check }
}
export async function pullMail() {
  if (pulling) {
    pullAgain = true
    return
  }
  pulling = true
  try {
    do {
      pullAgain = false
      await pullMailOnce()
    } while (pullAgain)
  } finally {
    pulling = false
  }
}
async function pullMailOnce() {
  {
    const { data } = await sb.from('zt_mailbox').select('*').order('id').limit(200)
    if (!data?.length) return
    if (data.length === 200) pullAgain = true
    const blocked = app.get().blocked
    const unread: Record<string, number> = {}
    let gotMsg = false
    for (const row of data) {
      const p = row.payload as any
      if (!blocked.includes(row.from_id) && p.signal) {
        await applySignal(row.from_id, 'dm:' + row.from_id, p as Signal)
      } else if (!blocked.includes(row.from_id)) {
        const m: LocalMsg = { id: p.id || uid(), thread: 'dm:' + row.from_id, from: row.from_id, text: p.text || '', kind: p.kind || 'text', data: p.data, poll: p.poll, game: cleanCard(p.game), ts: p.ts || Date.parse(row.created_at), ttl: p.ttl }
        if (p.ttl) m.expiresAt = Date.now() + p.ttl * 1000
        // a friend picks the id, so never let it replace a message already stored
        m.id = String(m.id).slice(0, 80)
        if (typeof m.text !== 'string') m.text = ''
        await addMsg(m)
        gotMsg = true
        if (app.get().openDM !== row.from_id) unread[row.from_id] = (unread[row.from_id] || 0) + 1
      }
    }
    const { error: delErr } = await sb.from('zt_mailbox').delete().in('id', data.map((r) => r.id))
    // couldn't clear them: stop here instead of pulling the same rows forever
    if (delErr) pullAgain = false
    // add to the latest counts (the user may have opened a thread while we were saving)
    app.set((s) => {
      const next = { ...s.unread }
      for (const [k, n] of Object.entries(unread)) if (s.openDM !== k) next[k] = (next[k] || 0) + n
      return { unread: next }
    })
    window.dispatchEvent(new CustomEvent('zeet:msgs'))
    if (!gotMsg) return
    sfx('message')
    if (document.hidden && settings.get().notifyDMs && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('ZeeT', { body: 'New message', icon: '/icon-192.png', tag: 'zeet-dm' })
    }
  }
}
export async function clearThread(thread: string) {
  const media: string[] = []
  await db.msgs.where('thread').equals(thread).each((m) => { if (m.data || m.need) media.push(m.id) })
  await db.msgs.where('thread').equals(thread).delete()
  await chatDeleted(thread, media)
  window.dispatchEvent(new CustomEvent('zeet:msgs'))
}
