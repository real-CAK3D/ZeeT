// ZeeT events (Game Night, Trivia Night...). Admins schedule them in the ZeeT Chat Discord;
// ZeeT Bot copies them here. They happen in the app: when one is live, the card sends you to Rooms.
import { useEffect, useState } from 'react'
import { CalendarDays, Radio } from 'lucide-react'
import { sb } from '../lib/supabase'
import { go } from '../lib/app'
import { useNow } from './kit'

type LiveEvent = { discord_id: string; title: string; description: string | null; starts_at: string; ends_at: string | null; live: boolean }

export function ServerEvents() {
  const [list, setList] = useState<LiveEvent[]>([])
  const now = useNow(60000)
  useEffect(() => {
    const load = () => sb.from('zt_live_events').select('*').order('starts_at').limit(4).then(({ data }) => setList((data as LiveEvent[]) || []))
    load()
    const t = setInterval(load, 120000)
    return () => clearInterval(t)
  }, [])
  const soon = list.filter((e) => e.live || Date.parse(e.starts_at) - now < 7 * 864e5)
  if (!soon.length) return null
  return (
    <section>
      <h2><CalendarDays size={18} /> ZeeT events</h2>
      <div className="col" style={{ gap: 8 }}>
        {soon.map((e) => {
          const live = e.live || (Date.parse(e.starts_at) <= now && (!e.ends_at || Date.parse(e.ends_at) > now))
          return (
            <div key={e.discord_id} className={'card row zev' + (live ? ' live' : '')}>
              <div className="grow">
                <b>{e.title}</b>
                <div className="small sub">
                  {live ? 'Live now. Pull up with your gang!' : new Date(e.starts_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                </div>
              </div>
              {live ? <button className="btn primary sm" onClick={() => go('rooms')}><Radio size={14} /> Pull up</button> : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}
