// A bot review room's Code tab: the waiting version's files (copy any of them), where the check stands,
// and for creators the Approve / Needs changes buttons right here, so they can decide after trying the commands.
import { useEffect, useState } from 'react'
import { ShieldCheck, FileCode2, RotateCcw } from 'lucide-react'
import { reviewRoomCode, releaseReview, dropRoomZts, type ReviewCode } from '../lib/zts/client'
import { openStudio } from '../lib/zts/slash'
import { app, toast } from '../lib/app'
import { CodeFiles } from './ZtsStudio'

const STATUS: Record<string, string> = { pending: 'Waiting for a check', live: 'Approved, it\'s live', declined: 'Sent back for changes', old: 'Replaced by a newer version', pulled: 'Turned off' }

export function ReviewRoomCode({ roomId }: { roomId: string }) {
  const [c, setC] = useState<ReviewCode | null | undefined>(undefined)
  const me = app.use((s) => s.me)
  const creator = (me?.roles || []).some((r) => r === 'creator' || r === 'owner')
  const load = () => reviewRoomCode(roomId).then(setC, (e) => { toast(e.message, '⚠️'); setC(null) })
  useEffect(() => { load() }, [roomId])
  if (c === undefined) return <p className="sub">Loading the code…</p>
  if (!c) return <p className="sub">This room's bot version is gone.</p>
  const mine = c.owner_id === me?.id
  const decide = async (ok: boolean) => {
    const note = ok ? prompt('Note for them (optional)', '') : prompt('What should they change?', '')
    if (!ok && note === null) return
    try {
      await releaseReview(c.id, ok, note || undefined)
      dropRoomZts(roomId)
      toast(ok ? 'Live!' : 'Sent back', ok ? '✅' : '↩️')
      load()
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  return (
    <div className="review-room">
      <div className="card review-head">
        <div className="row" style={{ gap: 8 }}>
          <ShieldCheck size={18} />
          <b className="grow">{c.bot} · bot check</b>
          <span className={'zts-st ' + (c.status === 'pending' ? 'wait' : c.status === 'live' ? 'live' : c.status === 'declined' ? 'bad' : 'draft')}>{STATUS[c.status] || c.status}</span>
        </div>
        <p className="sub small">
          A private room for checking this bot: only its maker and the creators can get in. While it's waiting, the bot runs this version here, so type its commands in the call chat to try them. Test runs use pretend memory, so nothing touches the real bot.
        </p>
        <div className="sub small">{c.manifest.commands.map((x) => '/' + x.name).join(' ') || 'no commands'}{c.manifest.join ? ' · welcome event' : ''}{c.manifest.triggers ? ' · triggers: ' + c.manifest.triggers.words.join(', ') : ''}</div>
        {c.note && <div className="sub small">Creator's note: "{c.note}"</div>}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {creator && !mine && c.status === 'pending' && <>
            <button className="btn small" onClick={() => decide(true)}>Approve</button>
            <button className="btn ghost small" onClick={() => decide(false)}>Needs changes</button>
          </>}
          {mine && <button className="btn ghost small" onClick={() => openStudio()}><FileCode2 size={14} /> Open my Studio</button>}
          <button className="btn ghost small" onClick={load}><RotateCcw size={14} /> Refresh</button>
        </div>
      </div>
      <CodeFiles files={c.files} live={c.live} />
    </div>
  )
}
