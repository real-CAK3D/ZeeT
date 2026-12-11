// The Bot Room key: shows up in the Swag shop after a full day on ZeeT. Buying it unlocks the door to your own
// bot's room, and with it your own bot (until then ZeeT Bot, the app's bot, does everything).
import { useEffect, useState } from 'react'
import { KeyRound, Lock, DoorOpen } from 'lucide-react'
import { app, toast } from '../lib/app'
import { myBot } from '../lib/commands'
import { roomStatus, buyRoom, openBotRoom, type RoomStatus } from '../lib/brain/client'
import { Ico } from './icons'
import { busyClick } from './kit'

export function useKeyStatus() {
  const [st, setSt] = useState<RoomStatus | null>(null)
  const load = () => roomStatus().then(setSt, () => {})
  useEffect(() => {
    load()
    const h = () => load()
    window.addEventListener('zeet:bot-key', h)
    return () => window.removeEventListener('zeet:bot-key', h)
  }, [])
  return st
}
export function useCountdown(to?: string) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const ms = Math.max(0, (to ? new Date(to).getTime() : 0) - now)
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000)
  return { done: ms === 0, text: h ? `${h}h ${m}m` : `${m}m ${s}s` }
}
export const goShop = () => { window.dispatchEvent(new CustomEvent('zeet:bot-room-close')); app.set({ tab: 'shop' }) }

/** the key, as sold in the Swag shop */
export function BotKeyCard() {
  const st = useKeyStatus()
  const cd = useCountdown(st?.key_at)
  const points = app.use((s) => s.me?.points ?? 0)
  if (!st) return null
  const ready = st.key || cd.done
  const short = st.price - points
  return (
    <div className={'card botkey' + (st.owned ? ' owned' : ready ? ' ready' : '')} data-help="bot-key">
      <div className="botkey-ico"><Ico i={st.owned ? DoorOpen : ready ? KeyRound : Lock} size={30} /></div>
      <div className="grow">
        <b>Bot Room key</b>
        <div className="sub small">
          {st.owned ? 'Yours! Your own bot is awake and its room is open.'
            : ready ? 'Unlocks the door to your own bot’s room and wakes up your very own bot.'
            : `Shows up after your first full day on ZeeT. Ready in ${cd.text}.`}
        </div>
      </div>
      {st.owned ? (
        <button className="btn small" onClick={() => openBotRoom()}>Open room</button>
      ) : ready ? (
        <button className="btn small" disabled={short > 0} title={short > 0 ? `You need ${short.toLocaleString()} more aura` : undefined}
          onClick={busyClick(async () => {
            try {
              await buyRoom(); await myBot(true)
              window.dispatchEvent(new CustomEvent('zeet:bot-key'))
              toast('Big W! The key is yours. Your bot is awake', '🔑')
              openBotRoom()
            } catch (e) { toast((e as Error).message, '⚠️') }
          })}>
          <Ico e="🪙" /> {st.price.toLocaleString()}
        </button>
      ) : (
        <span className="chip small" aria-label="Locked"><Ico i={Lock} /> {cd.text}</span>
      )}
      {!st.owned && ready && short > 0 && <div className="botkey-short sub small">You need {short.toLocaleString()} more aura</div>}
    </div>
  )
}
