import { useState } from 'react'
import { ContactRound, MoreHorizontal, QrCode, ScanLine, UserPlus } from 'lucide-react'
import { ContactsSheet } from '../ui/Contacts'
import { motion } from 'motion/react'
import { app, addFriend, acceptFriend, removeFriend, blockUser, report, sendToUserLive, toast, copyText } from '../lib/app'
import { APP_URL } from '../lib/supabase'
import { alerts, toggleAlert } from '../lib/alerts'
import { levelFor } from '../lib/theme'
import { Avatar, QR, Scanner, Sheet, Name, TitleTag } from '../ui/kit'
import { NowPlayingLine } from '../ui/NowPlaying'
import { Ico } from '../ui/icons'
import { handleScan } from './Rooms'
import { openGangMap } from '../lib/gangmap'
import { ZeetNetCard } from '../ui/ZeetNet'
import { DropsCard } from '../ui/Drops'

export default function Friends() {
  const s = app.use()
  const watched = alerts.use((a) => a.people)
  const me = s.me!
  const [code, setCode] = useState('')
  const [view, setView] = useState<'gang' | 'add' | 'code'>('gang')
  const [scan, setScan] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const link = `${APP_URL}/f/${me.friend_code}`
  const incoming = s.friends.filter((f) => f.incoming && f.status === 'pending')
  const outgoing = s.friends.filter((f) => !f.incoming && f.status === 'pending')
  const friends = s.friends.filter((f) => f.status === 'accepted').sort((a, b) => Number(!!s.online[b.profile.id]) - Number(!!s.online[a.profile.id]))
  const sel = s.friends.find((f) => f.profile.id === menu)?.profile
  const [contacts, setContacts] = useState(false)

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between">
        <h1>Gang</h1>
        <button className="btn" onClick={openGangMap}><Ico e="🗺️" /> Gang map</button>
      </div>
      <ContactsSheet open={contacts} onClose={() => setContacts(false)} />
      {/* three places: your gang, adding someone, and your own code to share */}
      <div className="seg" role="tablist" aria-label="Gang sections">
        <button role="tab" aria-selected={view === 'gang'} className={view === 'gang' ? 'on' : ''} onClick={() => setView('gang')}><Ico e="👯" /> My gang{incoming.length > 0 && <span className="seg-dot">{incoming.length}</span>}</button>
        <button role="tab" aria-selected={view === 'add'} className={view === 'add' ? 'on' : ''} onClick={() => setView('add')}><Ico i={UserPlus} /> Add someone</button>
        <button role="tab" aria-selected={view === 'code'} className={view === 'code' ? 'on' : ''} onClick={() => setView('code')}><Ico i={QrCode} /> My code</button>
      </div>

      {view === 'add' && (
        <div className="col" style={{ gap: 12 }}>
          <div className="card col" style={{ gap: 8 }}>
            <b>Type their gang code or username</b>
            <div className="sub small">Their 7-digit gang code or @username is on their My code tab.</div>
            <div className="row">
              <input className="in grow" placeholder="Gang code or @username" aria-label="Gang code or username" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && addFriend(code.replace('@', '')).then(() => setCode(''))} />
              <button className="btn primary" disabled={!code.trim()} onClick={() => addFriend(code.replace('@', '')).then(() => setCode(''))}>Send request</button>
            </div>
          </div>
          <button className="card row gang-opt" onClick={() => setScan(true)}>
            <span className="gang-opt-ico"><Ico i={ScanLine} size={24} /></span>
            <span className="grow"><b>Scan their QR</b><span className="sub small"> Point your camera at the QR on their phone</span></span>
          </button>
          <button className="card row gang-opt" onClick={() => setContacts(true)}>
            <span className="gang-opt-ico"><Ico i={ContactRound} size={24} /></span>
            <span className="grow"><b>Find people from your contacts</b><span className="sub small"> See which of your contacts are on ZeeT</span></span>
          </button>
          {outgoing.length > 0 && (
            <section>
              <h2><Ico e="⏳" /> Requests you sent</h2>
              {outgoing.map((f) => (
                <div key={f.profile.id} className="row small" style={{ marginBottom: 6 }}>
                  <Avatar emoji={f.profile.avatar} color={f.profile.color} size={28} url={f.profile.avatar_url} flair={f.profile.flair} />
                  <span className="grow">{f.profile.display_name}</span>
                  <button className="btn sm" onClick={() => removeFriend(f.profile.id)}>Cancel</button>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {view === 'code' && (
        <div className="card col gang-code" style={{ alignItems: 'center', gap: 10 }}>
          <div className="small sub">Your gang code</div>
          <div className="code" style={{ fontSize: 30 }}>{me.friend_code}</div>
          <div className="tiny sub">or @{me.handle}</div>
          <QR text={link} />
          <p className="small sub" style={{ textAlign: 'center', margin: 0 }}>Your gang scans this with their phone camera. If they don’t have ZeeT yet, it opens the app so they can join, then adds you.</p>
          <div className="row">
            <button className="btn" onClick={() => copyText(link, 'Link copied')}><Ico e="📋" /> Copy link</button>
            {'share' in navigator && <button className="btn primary" onClick={() => navigator.share({ title: 'Add me on ZeeT', url: link }).catch(() => {})}><Ico e="📤" /> Share</button>}
          </div>
        </div>
      )}

      {view === 'gang' && <>
      <DropsCard />
      <ZeetNetCard />
      {incoming.length > 0 && (
        <section>
          <h2><Ico e="📬" /> Gang requests</h2>
          {incoming.map((f) => (
            <motion.div key={f.profile.id} className="card row" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ marginBottom: 8 }}>
              <Avatar emoji={f.profile.avatar} color={f.profile.color} size={40} url={f.profile.avatar_url} flair={f.profile.flair} uid={f.profile.id} />
              <div className="grow">
                <b><Name p={f.profile} /></b> <TitleTag flair={f.profile.flair} />
                <div className="tiny sub">@{f.profile.handle}</div>
              </div>
              <button className="btn primary sm" onClick={() => acceptFriend(f.profile.id)}>
                Accept
              </button>
              <button className="btn sm" onClick={() => removeFriend(f.profile.id)}>
                Decline
              </button>
            </motion.div>
          ))}
        </section>
      )}

      <section>
        <h2><Ico e="👯" /> Your gang ({friends.length})</h2>
        {friends.length === 0 && <div className="card empty">No gang yet. Touch grass and add some: tap Add someone, or share your code from My code.</div>}
        <div className="col" style={{ gap: 8 }}>
          {friends.map((f, i) => {
            const o = s.online[f.profile.id]
            return (
              <motion.div key={f.profile.id} className="card row" style={{ padding: 12 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                <Avatar emoji={f.profile.avatar} color={f.profile.color} size={46} online={!!o && !o.room} live={!!o?.room} url={f.profile.avatar_url} flair={f.profile.flair} uid={f.profile.id} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <b><Name p={f.profile} /></b> <TitleTag flair={f.profile.flair} />
                    <span className="lvl">{levelFor(f.profile.xp)}</span>
                  </div>
                  <div className="tiny sub">{o?.room ? <><Ico e="🔴" /> In {o.roomName}</> : o ? <><Ico e="🟢" /> Online</> :`Seen ${new Date(f.profile.last_seen).toLocaleDateString()}`}</div>
                  <NowPlayingLine p={f.profile} />
                </div>
                <button
                  className="iconbtn"
                  title="Alert me when they come online"
                  aria-label={(watched.includes(f.profile.id) ? 'Stop alerts for ' : 'Alert me when this person is on: ') + f.profile.display_name}
                  aria-pressed={watched.includes(f.profile.id)}
                  onClick={() => {
                    toggleAlert('people', f.profile.id)
                    toast(watched.includes(f.profile.id) ? `You won't get alerts for ${f.profile.display_name}` : `Bet. You'll get an alert when ${f.profile.display_name} is on`, '🔔')
                  }}
                >
                  <Ico e={watched.includes(f.profile.id) ? '🔔' : '🔕'} />
                </button>
                <button className="iconbtn" onClick={() => app.set({ tab: 'chats', openDM: f.profile.id })} aria-label="Message">
                  <Ico e="💬" />
                </button>
                <button className="iconbtn" onClick={() => setMenu(f.profile.id)} aria-label="More"><Ico i={MoreHorizontal} /></button>
              </motion.div>
            )
          })}
        </div>
      </section>

      </>}

      <Sheet open={scan} onClose={() => setScan(false)} title="Scan a gang member's QR">
        {scan && (
          <Scanner
            onResult={(t) => {
              setScan(false)
              handleScan(t)
            }}
          />
        )}
      </Sheet>
      <Sheet open={!!sel} onClose={() => setMenu(null)} title={sel?.display_name}>
        {sel && (
          <div className="col">
            <button className="btn" onClick={() => sendToUserLive(sel.id, 'nudge', {}).then(() => { toast('Nudged!', '👉'); setMenu(null) })}>
              <Ico e="👉" /> Nudge
            </button>
            <button className="btn" onClick={async () => { if (!confirm(`Remove ${sel.display_name} from your gang?`)) return; await removeFriend(sel.id); setMenu(null) }}>
              <Ico e="💔" /> Remove from gang
            </button>
            <button className="btn" onClick={async () => { const r = prompt('What happened?'); if (r) await report(sel.id, r); setMenu(null) }}>
              <Ico e="🛡️" /> Report
            </button>
            <button className="btn danger" onClick={async () => { if (confirm(`Block ${sel.display_name}? They won't be able to message or add you.`)) { await blockUser(sel.id); setMenu(null) } }}>
              <Ico e="🚫" /> Block
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
