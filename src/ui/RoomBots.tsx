// The room's Bots tab: which bots work here, requests to bring a bot in, and "Bring my bot".
import { useEffect, useState } from 'react'
import { Check, X, LogOut, Bot as BotIco } from 'lucide-react'
import { app, toast } from '../lib/app'
import { sb } from '../lib/supabase'
import { busyClick } from './kit'
import { BotAvatar, BotTag } from './Slash'
import { roomBots, dropRoomBot, dropRoomGames, type RoomBot } from '../lib/botgames'
import { myBot, type Bot } from '../lib/commands'

type Req = { owner_id: string; name: string; face: string; by: string; handle: string; at: string; games: string[] }

export function RoomBots({ roomId, ownerId, myRank }: { roomId: string; ownerId: string; myRank: number }) {
  const me = app.use((s) => s.userId)
  const [bots, setBots] = useState<RoomBot[]>([])
  const [reqs, setReqs] = useState<Req[]>([])
  const [mine, setMine] = useState<Bot | null>(null)
  const admin = myRank >= 3
  const load = async () => {
    dropRoomBot()
    dropRoomGames()
    const [b, r] = await Promise.all([roomBots(roomId), sb.rpc('zt_room_bot_requests', { p_room: roomId })])
    setBots(b)
    setReqs(Array.isArray(r.data) ? (r.data as Req[]) : [])
    myBot(true).then(setMine, () => {})
  }
  useEffect(() => { load() }, [roomId])

  const host = bots.find((b) => b.host)
  const guests = bots.filter((b) => !b.host)
  const myGuest = guests.find((b) => b.owner_id === me)
  const myReq = reqs.find((r) => r.owner_id === me)
  const isOwner = ownerId === me

  return (
    <div className="col room-bots">
      <div className="small sub">
        ZeeT Bot answers / commands here{host ? `, unless the owner's bot is in charge (it is: ${host.name})` : ''}. Verified bots can join with the room owner's OK and bring their games.
      </div>

      <label className="slbl">Working here</label>
      <div className="rbot-row">
        <BotAvatar face={host ? host.face : 'zeet'} size={34} />
        <div className="grow"><b>{host ? host.name : 'ZeeT Bot'}</b> <BotTag verified={!host || host.verified} /><div className="sub small">Answers every command</div></div>
      </div>
      {guests.map((b) => (
        <div key={b.owner_id} className="rbot-row">
          <BotAvatar face={b.face} size={34} />
          <div className="grow"><b>{b.name}</b> <BotTag verified /><div className="sub small">Guest bot · {b.by}'s</div></div>
          {(admin || b.owner_id === me) && (
            <button className="btn sm" aria-label={'Remove ' + b.name} onClick={busyClick(async () => {
              const { error } = await sb.rpc('zt_room_bot_remove', { p_room: roomId, p_owner: b.owner_id })
              if (error) return toast(error.message, '⚠️')
              toast(b.name + ' left the room', '👋')
              load()
            })}><LogOut size={14} /> {b.owner_id === me ? 'Take out' : 'Remove'}</button>
          )}
        </div>
      ))}

      {admin && reqs.length > 0 && <label className="slbl">Wants to join ({reqs.length})</label>}
      {admin && reqs.map((r) => (
        <div key={r.owner_id} className="card rbot-req">
          <div className="row" style={{ gap: 10 }}>
            <BotAvatar face={r.face} size={34} />
            <div className="grow">
              <b>{r.name}</b> <BotTag verified />
              <div className="sub small">{r.by} (@{r.handle}) wants to bring their bot in{r.games.length ? ' · games: ' + r.games.map((g) => '/' + g).join(', ') : ''}</div>
            </div>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn sm primary" onClick={busyClick(async () => {
              const { error } = await sb.rpc('zt_room_bot_decide', { p_room: roomId, p_owner: r.owner_id, p_ok: true })
              if (error) return toast(error.message, '⚠️')
              toast(r.name + ' is in', '🤖')
              load()
            })}><Check size={14} /> Let it in</button>
            <button className="btn sm" onClick={busyClick(async () => {
              const { error } = await sb.rpc('zt_room_bot_decide', { p_room: roomId, p_owner: r.owner_id, p_ok: false })
              if (error) return toast(error.message, '⚠️')
              load()
            })}><X size={14} /> No thanks</button>
          </div>
        </div>
      ))}

      {!isOwner && !myGuest && (
        <>
          <label className="slbl">Your bot</label>
          {myReq ? (
            <div className="sub small">You asked to bring {myReq.name} in. Waiting on the room owner.</div>
          ) : mine?.verify_state === 'verified' ? (
            <button className="btn primary" onClick={busyClick(async () => {
              const { error } = await sb.rpc('zt_room_bot_ask', { p_room: roomId })
              if (error) return toast(error.message, '⚠️')
              toast('Asked the room owner', '📨')
              load()
            })}><BotIco size={16} /> Bring {mine.name} in</button>
          ) : (
            <div className="sub small">Get your bot verified by a creator first (Settings → My ZeeT Bot & commands), then you can ask to bring it here.</div>
          )}
        </>
      )}
    </div>
  )
}
