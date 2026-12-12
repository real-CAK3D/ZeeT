// The inbox (bell): everything that happened to you while you were away, in one list.
// Rows come from the server only (gang requests, badges, gifts, vibe replies, staff replies, ideas,
// prizes, events, game turns, calls). DMs are never copied here; they live on devices.
import { useEffect, useState } from 'react'
import { Bell, UserPlus, Award, Gift, MessageCircle, LifeBuoy, Worm, Trophy, Calendar, Gamepad2, Phone, Megaphone, CheckCheck, Trash2, DoorOpen, Terminal, type LucideIcon } from 'lucide-react'
import { app, go, toast } from '../lib/app'
import { sb } from '../lib/supabase'
import { createStore } from '../lib/store'
import { Sheet, openProfile, timeAgo } from './kit'
import { Ico } from './icons'

export type InboxItem = { id: number; kind: string; title: string; body: string; link: string; from_id: string | null; read_at: string | null; created_at: string }
export const inbox = createStore({ open: false, unread: 0 })
export const openInbox = () => inbox.set({ open: true })

const ago = (t: string) => { const a = timeAgo(t); return a === 'just now' ? a : a + ' ago' }

const ICON: Record<string, LucideIcon> = {
  gang: UserPlus, badge: Award, gift: Gift, vibe: MessageCircle, ticket: LifeBuoy, idea: Worm,
  prize: Trophy, event: Calendar, game: Gamepad2, call: Phone, system: Megaphone, botroom: DoorOpen, cmdboard: Terminal
}

/** follow an inbox link to the right place in the app */
export function followLink(link: string) {
  const me = app.get().userId
  if (!link) return
  if (link.startsWith('settings:')) {
    const sec = link.slice(9)
    sessionStorage.setItem('zeet:settings-sec', sec)
    go('settings')
    window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: sec }))
  } else if (link.startsWith('badge:') || link === 'profile:me') {
    if (me) openProfile(me)
  } else if (link.startsWith('/?')) {
    const q = new URLSearchParams(link.slice(2))
    const dm = q.get('dm')
    const join = q.get('join')
    if (dm) app.set((s) => ({ tab: 'chats', openDM: dm, unread: { ...s.unread, [dm]: 0 } }))
    else if (join) app.set({ pendingJoin: join.toUpperCase() } as any)
    else go('home')
  } else if (link.startsWith('botroom:')) {
    window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: link.slice(8) } }))
  } else if (link === 'cmdboard') {
    window.dispatchEvent(new CustomEvent('zeet:cmd-board'))
  } else if (link === 'studio') {
    window.dispatchEvent(new CustomEvent('zeet:zts-studio', { detail: {} }))
  } else if (link === 'bot') {
    window.dispatchEvent(new CustomEvent('zeet:bot'))
  } else if (link.startsWith('room-bots:')) {
    sessionStorage.setItem('zeet:room-tab', 'bots')
    window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: link.slice(10) }))
  } else if (['home', 'rooms', 'chats', 'board', 'friends', 'progress', 'shop', 'settings'].includes(link)) {
    go(link as any)
  }
}

/** the bell button with its unread count */
export function InboxBell() {
  const unread = inbox.use((s) => s.unread)
  return (
    <button className="iconbtn inbox-bell" onClick={openInbox} aria-label={unread ? `Inbox, ${unread} new` : 'Inbox'} data-help="inbox">
      <Ico i={Bell} />
      {unread > 0 && <span className="inbox-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
  )
}

/** keeps the unread count live (mounted once in App) */
export function InboxWatch() {
  const me = app.use((s) => s.userId)
  useEffect(() => {
    if (!me) return
    const count = () => sb.from('zt_inbox').select('id', { count: 'exact', head: true }).is('read_at', null).then(({ count }) => inbox.set({ unread: count || 0 }))
    count()
    const ch = sb
      .channel('inbox-' + me)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'zt_inbox', filter: 'user_id=eq.' + me }, (p) => {
        inbox.set((s) => ({ unread: s.unread + 1 }))
        window.dispatchEvent(new CustomEvent('zeet:inbox', { detail: p.new }))
      })
      .subscribe()
    const t = setInterval(count, 120000) // in case realtime drops
    return () => { clearInterval(t); sb.removeChannel(ch) }
  }, [me])
  return null
}

export function InboxSheet() {
  const { open } = inbox.use()
  const [list, setList] = useState<InboxItem[] | null>(null)
  const load = () => sb.from('zt_inbox').select('*').order('created_at', { ascending: false }).limit(100).then(({ data, error }) => {
    if (error) toast("Couldn't load your inbox: " + error.message, '⚠️')
    setList((data as InboxItem[]) || [])
  })
  useEffect(() => { if (open) load() }, [open])
  useEffect(() => {
    const h = (e: Event) => open && setList((l) => [(e as CustomEvent).detail as InboxItem, ...(l || [])])
    window.addEventListener('zeet:inbox', h)
    return () => window.removeEventListener('zeet:inbox', h)
  }, [open])
  const close = () => inbox.set({ open: false })
  async function tap(i: InboxItem) {
    if (!i.read_at) {
      sb.rpc('zt_inbox_read', { p_id: i.id }).then(() => {})
      inbox.set((s) => ({ unread: Math.max(0, s.unread - 1) }))
      setList((l) => l && l.map((x) => (x.id === i.id ? { ...x, read_at: new Date().toISOString() } : x)))
    }
    if (i.link) { close(); followLink(i.link) }
  }
  async function readAll() {
    await sb.rpc('zt_inbox_read', { p_id: null })
    inbox.set({ unread: 0 })
    setList((l) => l && l.map((x) => ({ ...x, read_at: x.read_at || new Date().toISOString() })))
  }
  async function clear() {
    if (!confirm('Clear your whole inbox? This can\'t be undone.')) return
    await sb.rpc('zt_inbox_clear')
    inbox.set({ unread: 0 })
    setList([])
  }
  return (
    <Sheet open={open} onClose={close} title="🔔 Inbox">
      <div className="col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm" onClick={readAll} disabled={!list?.some((x) => !x.read_at)}><Ico i={CheckCheck} /> Mark all read</button>
          <button className="btn sm ghost" onClick={clear} disabled={!list?.length}><Ico i={Trash2} /> Clear</button>
        </div>
        {list === null ? (
          <div className="sub small">Loading…</div>
        ) : list.length === 0 ? (
          <div className="empty small sub">Nothing here yet. Gang requests, badges, gifts, replies, prizes and idea news land here.</div>
        ) : (
          <div className="inbox-list">
            {list.map((i) => (
              <button key={i.id} className={'inbox-item' + (i.read_at ? '' : ' new')} onClick={() => tap(i)}>
                <span className={'inbox-ico k-' + i.kind}><Ico i={ICON[i.kind] || Bell} /></span>
                <span className="grow">
                  <b>{i.title}</b>
                  {i.body && <span className="small sub inbox-body">{i.body}</span>}
                  <span className="tiny sub">{ago(i.created_at)}</span>
                </span>
                {!i.read_at && <span className="inbox-dot" aria-label="new" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  )
}
