// Always mounted: opens the Bot Room (loaded only when someone opens it) and tells you once when your key shows up.
import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { app } from '../lib/app'
import { roomStatus } from '../lib/brain/client'
import { goShop } from './BotKey'
import { helperSay } from './Helper'

const BotRoom = lazy(() => import('./BotRoom'))

/** always mounted: listens for "open the Bot Room", and tells you once when your key shows up */
export function BotRoomHost() {
  // '' = your own room, otherwise the id of the gang member whose room you're visiting
  const [open, setOpen] = useState<null | string>(null)
  const me = app.use((s) => s.me)
  useEffect(() => {
    const o = (e: Event) => { const v = (e as CustomEvent).detail?.visit as string | null | undefined; setOpen(v && v !== app.get().userId ? v : '') }
    const c = () => setOpen(null)
    window.addEventListener('zeet:bot-room', o)
    window.addEventListener('zeet:bot-room-close', c)
    return () => { window.removeEventListener('zeet:bot-room', o); window.removeEventListener('zeet:bot-room-close', c) }
  }, [])
  useEffect(() => {
    if (!me) return
    const k = 'zeet:bot-key-told:' + me.id
    if (localStorage.getItem(k)) return
    const t = setTimeout(() => roomStatus().then((r) => {
      if (!r.key || r.owned) return
      localStorage.setItem(k, '1')
      helperSay({ title: 'Your key is in the shop!', text: 'You’ve been here a whole day, so your Bot Room key is in the Swag shop now. Buy it to open the door and wake up your very own bot.', actions: [{ label: 'Go to the Swag shop', primary: true, run: goShop }, { label: 'Later' }] })
    }, () => {}), 6000)
    return () => clearTimeout(t)
  }, [me?.id])
  if (open === null) return null
  return createPortal(<Suspense fallback={<div className="botroom"><div className="botroom-gate"><div className="sub">Cooking…</div></div></div>}><BotRoom key={open || 'mine'} visit={open} onClose={() => setOpen(null)} /></Suspense>, document.body)
}

