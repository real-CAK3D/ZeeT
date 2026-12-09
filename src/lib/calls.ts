// Messenger-style 1:1 calls: ring a gang member, they answer or decline; no answer in 30s = missed,
// and the caller can leave a quick message. Signals travel live on the personal user channel
// (event 'call'); the server (zt_call_start / zt_call_set) checks friendship and sends the
// "is calling" / "Missed call" push notifications when the app is closed.
import { sb, type Profile, type Room } from './supabase'
import { createStore } from './store'
import { app, toast, sendToUserLive, sendDM } from './app'
import { saveMsg, uid } from './db'
import { ringLoop } from './sounds'

export type CallPeer = Pick<Profile, 'id' | 'display_name' | 'avatar' | 'color' | 'avatar_url'>
export type Ring = {
  id: string
  room_id: string
  video: boolean
  peer: CallPeer
  dir: 'in' | 'out'
  phase: 'ringing' | 'connecting' | 'noanswer' | 'declined'
}
export const ring = createStore<{ r: Ring | null }>({ r: null })

const RING_MS = 30000
let timer = 0
let stopSound: (() => void) | null = null
function sound(kind: 'in' | 'out' | null) {
  stopSound?.()
  stopSound = kind ? ringLoop(kind) : null
}
function clear() {
  clearTimeout(timer)
  sound(null)
  ring.set({ r: null })
}

/** a little "📞 Missed call" line in the DM thread (stays on this device, like all DMs) */
async function logCall(peerId: string, text: string, mine: boolean) {
  const me = app.get().userId
  await saveMsg({ id: uid(), thread: 'dm:' + peerId, from: mine ? me : peerId, text, kind: 'system', ts: Date.now(), mine })
  window.dispatchEvent(new CustomEvent('zeet:msgs'))
}
const kindWord = (v: boolean) => (v ? 'video call' : 'voice call')

const send = (to: string, payload: Record<string, unknown>) => sendToUserLive(to, 'call', payload).catch(() => {})

/** the 1:1 call we're in, so hanging up can mark it ended on the server */
let liveCall: { id: string; room: string } | null = null
window.addEventListener('zeet:left-room', (e) => {
  const room = (e as CustomEvent<string>).detail
  if (liveCall && liveCall.room === room) {
    sb.rpc('zt_call_set', { p_id: liveCall.id, p_status: 'ended' })
    liveCall = null
  }
})

async function join(roomId: string, cam: boolean, callId?: string) {
  if (callId) liveCall = { id: callId, room: roomId }
  const { data, error } = await sb.from('zt_rooms').select('*').eq('id', roomId).single()
  if (error || !data) return toast("Couldn't connect the call", '⚠️')
  window.dispatchEvent(new CustomEvent('zeet:join-call', { detail: { room: data as Room, cam } }))
}

/** start ringing a friend */
export async function callFriend(p: CallPeer, video: boolean) {
  if (ring.get().r) return
  const { data, error } = await sb.rpc('zt_call_start', { p_to: p.id, p_video: video })
  if (error || !data?.ok) return toast(data?.reason || error?.message || "Couldn't call", data?.busy ? '🔕' : '📵')
  const me = app.get().me!
  ring.set({ r: { id: data.id, room_id: data.room_id, video, peer: p, dir: 'out', phase: 'ringing' } })
  sound('out')
  send(p.id, { t: 'ring', id: data.id, room_id: data.room_id, video, avatar: me.avatar, color: me.color, avatar_url: me.avatar_url })
  timer = window.setTimeout(noAnswer, RING_MS)
}

async function noAnswer() {
  const r = ring.get().r
  if (!r || r.dir !== 'out' || r.phase !== 'ringing') return
  sound(null)
  ring.set({ r: { ...r, phase: 'noanswer' } })
  await sb.rpc('zt_call_set', { p_id: r.id, p_status: 'missed' })
  send(r.peer.id, { t: 'missed', id: r.id })
  logCall(r.peer.id, `📞 ${r.peer.display_name} missed your ${kindWord(r.video)}`, true)
}

/** caller hangs up before anyone answered */
export async function cancelCall() {
  const r = ring.get().r
  if (!r) return
  if (r.dir === 'out' && r.phase === 'ringing') {
    await sb.rpc('zt_call_set', { p_id: r.id, p_status: 'cancelled' })
    send(r.peer.id, { t: 'missed', id: r.id })
    logCall(r.peer.id, `📞 You called · no answer`, true)
  }
  clear()
}

export async function answerCall() {
  const r = ring.get().r
  if (!r || r.dir !== 'in') return
  sound(null)
  ring.set({ r: { ...r, phase: 'connecting' } })
  const { data } = await sb.rpc('zt_call_set', { p_id: r.id, p_status: 'accepted' })
  if (!data?.ok) {
    clear()
    return toast(data?.reason || 'That call already ended', '📵')
  }
  send(r.peer.id, { t: 'answer', id: r.id })
  logCall(r.peer.id, `📞 ${r.video ? 'Video' : 'Voice'} call with ${r.peer.display_name}`, false)
  clear()
  join(r.room_id, r.video, r.id)
}

export async function declineCall() {
  const r = ring.get().r
  if (!r || r.dir !== 'in') return
  await sb.rpc('zt_call_set', { p_id: r.id, p_status: 'declined' })
  send(r.peer.id, { t: 'decline', id: r.id })
  logCall(r.peer.id, `📞 You declined a ${kindWord(r.video)}`, false)
  clear()
}

/** caller: leave a quick text after no answer */
export async function leaveNote(text: string) {
  const r = ring.get().r
  if (!r || !text.trim()) return
  await sendDM(r.peer.id, { text: text.trim(), kind: 'text' })
  toast('Sent', '💬')
  clear()
}
export function closeRing() {
  clear()
}
export async function callAgain() {
  const r = ring.get().r
  if (!r) return
  clear()
  callFriend(r.peer, r.video)
}

function incoming(r: Ring) {
  const cur = ring.get().r
  if (cur && cur.id !== r.id) {
    // already on another ring: tell them we're busy (and close the call record)
    sb.rpc('zt_call_set', { p_id: r.id, p_status: 'declined' })
    send(r.peer.id, { t: 'decline', id: r.id })
    return
  }
  ring.set({ r })
  sound('in')
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    const c = ring.get().r
    if (c?.id === r.id && c.phase === 'ringing') {
      clear()
      toast(`Missed ${kindWord(r.video)} from ${r.peer.display_name}`, '📵')
    }
  }, RING_MS + 8000)
}

// live signals from the other side
window.addEventListener('zeet:call', (e) => {
  const d = (e as CustomEvent).detail as Record<string, any>
  const r = ring.get().r
  if (d.t === 'ring') {
    incoming({
      id: d.id,
      room_id: d.room_id,
      video: !!d.video,
      dir: 'in',
      phase: 'ringing',
      peer: { id: d.from, display_name: d.name || 'Someone', avatar: d.avatar || '🙂', color: d.color || '#a855f7', avatar_url: d.avatar_url || null }
    })
    return
  }
  if (!r || r.id !== d.id) return
  if (d.t === 'answer' && r.dir === 'out') {
    clear()
    join(r.room_id, r.video, r.id)
  } else if (d.t === 'decline' && r.dir === 'out') {
    clearTimeout(timer)
    sound(null)
    ring.set({ r: { ...r, phase: 'declined' } })
    logCall(r.peer.id, `📞 ${r.peer.display_name} couldn't pick up`, true)
  } else if (d.t === 'missed' && r.dir === 'in') {
    clear()
    toast(`Missed ${kindWord(r.video)} from ${r.peer.display_name}`, '📵')
    logCall(r.peer.id, `📞 Missed ${kindWord(r.video)} from ${r.peer.display_name}`, false)
  }
})

/** opening the app (or tapping the "is calling" push): pick up a call that is still ringing */
export async function checkRinging(onlyId?: string) {
  const me = app.get().userId
  if (!me || ring.get().r) return
  let q = sb.from('zt_calls').select('*').eq('to_id', me).eq('status', 'ringing').gt('created_at', new Date(Date.now() - RING_MS).toISOString())
  if (onlyId) q = q.eq('id', onlyId)
  const { data } = await q.order('created_at', { ascending: false }).limit(1)
  const c = data?.[0]
  if (!c) {
    if (onlyId) toast('That call already ended', '📵')
    return
  }
  const { data: p } = await sb.from('zt_profiles').select('id, display_name, avatar, color, avatar_url').eq('id', c.from_id).single()
  if (!p) return
  incoming({ id: c.id, room_id: c.room_id, video: c.video, dir: 'in', phase: 'ringing', peer: p as CallPeer })
}
