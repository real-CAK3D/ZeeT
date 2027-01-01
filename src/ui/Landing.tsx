// Public landing page at /home: what ZeeT is, then "View app" → /.
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Video, MessageCircle, Sparkles, Flame, Gamepad2, Shield, Phone, Users, ArrowRight, Download, CreditCard, KeyRound, Bug, HelpCircle, CheckCircle2 } from 'lucide-react'
import { ZeetCoin } from './icons'
import { sb } from '../lib/supabase'
import { HumanCheck } from './HumanCheck'
import { ParticleNetwork } from '../fx/ParticleNetwork'

const FEATURES = [
  { i: Video, t: 'Hang out live', d: 'Drop into rooms with your gang. Video, voice, screen share, watch parties, a shared whiteboard and study timers.' },
  { i: Phone, t: 'Call anyone in your gang', d: 'Ring a friend like a normal phone call. Missed it? They can leave you a quick message.' },
  { i: MessageCircle, t: 'DMs that stay yours', d: 'Chats, voice notes, stickers and polls. Your chats live on your phone, with an optional backup only you can open.' },
  { i: Sparkles, t: 'Post your vibe', d: "Share what you're up to. Your gang can heart it and reply." },
  { i: ZeetCoin, t: 'Earn aura', d: 'Hang out, chat and finish side quests to earn aura, then spend it in the Swag shop.' },
  { i: CreditCard, t: 'Holo profile cards', d: 'A shiny holographic card for your profile with frames, name effects and animated headers.' },
  { i: Flame, t: 'Streaks and side quests', d: 'Show up every day to keep your streak. The longer it runs, the more quests unlock.' },
  { i: Gamepad2, t: 'Games and prizes', d: 'Scratch-offs, a daily W and the monthly pot.' },
  { i: Shield, t: 'Safe by default', d: 'Only your gang can reach you. Block, report and moderation tools are built in.' }
]
const STEPS = [
  { t: 'Make your account', d: 'Pick a name, a username and a password. No email or phone number needed.' },
  { t: 'Add your gang', d: 'Share your 7-digit gang code or QR code with friends.' },
  { t: 'Pull up', d: 'Open a room, call someone, or drop a vibe.' }
]

const up = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' } }

export function Landing() {
  useEffect(() => {
    document.title = 'ZeeT Chat™ · hang out with your gang'
  }, [])
  return (
    <div className="lp">
      <ParticleNetwork />
      <header className="lp-nav">
        <a href="/home" className="lp-brand" aria-label="ZeeT home">
          <img src="/logo.jpg" alt="ZeeT" />
          <span className="lp-word">ZeeT Chat<sup className="tm">™</sup></span>
        </a>
        <a className="btn primary" href="/">View app <ArrowRight size={16} /></a>
      </header>

      <main>
        <section className="lp-hero">
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <span className="lp-pill"><Users size={14} /> For friends, not followers</span>
            <h1>
              The hangout app <span className="gradtext">for your gang</span>
            </h1>
            <p className="lp-lead">ZeeT is a private space for you and your friends: video hangouts, calls, DMs and vibes, plus aura, streaks and drip to show off. No ads and no strangers.</p>
            <div className="lp-cta">
              <a className="btn primary lg" href="/">View app <ArrowRight size={18} /></a>
              <a className="btn lg" href="#how">How it works</a>
            </div>
            <div className="tiny sub" style={{ marginTop: 10 }}><Download size={12} /> Works in your browser. Add it to your home screen and it opens like a real app on iPhone and Android.</div>
          </motion.div>

          <motion.div className="lp-phone" initial={{ opacity: 0, rotate: 6, y: 40 }} animate={{ opacity: 1, rotate: -4, y: 0 }} transition={{ duration: 0.8, delay: 0.15, type: 'spring', stiffness: 80 }}>
            <div className="lp-screen">
              <div className="lp-mini-hero">
                <div className="lp-mini-av">👽</div>
                <div>
                  <b>Good evening, Zay</b>
                  <div className="tiny">✨ 12,480 aura · 🔥 9 day streak</div>
                </div>
              </div>
              <div className="lp-mini-card"><span className="dot live" /> <b>Study grind</b> · 4 here <span className="lp-mini-btn">Drop in</span></div>
              <div className="lp-mini-card"><span>✨</span> <b>CAK3D</b>: new holo just dropped 🔥 <span className="tiny sub">❤ 12</span></div>
              <div className="lp-mini-card"><span>📞</span> <b>Maya</b> is calling… <span className="lp-mini-btn good">Answer</span></div>
            </div>
          </motion.div>
        </section>

        <section className="lp-sec">
          <motion.h2 {...up}>Everything your group chat wishes it had</motion.h2>
          <div className="lp-grid">
            {FEATURES.map((f, i) => (
              <motion.div key={f.t} className="card lp-feat" {...up} transition={{ delay: (i % 3) * 0.08 }} whileHover={{ y: -4 }}>
                <span className="lp-ico"><f.i size={22} /></span>
                <b>{f.t}</b>
                <p className="small sub">{f.d}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <section className="lp-sec" id="how">
          <motion.h2 {...up}>How it works</motion.h2>
          <div className="lp-steps">
            {STEPS.map((s, i) => (
              <motion.div key={s.t} className="card lp-step" {...up} transition={{ delay: i * 0.1 }}>
                <span className="lp-num">{i + 1}</span>
                <b>{s.t}</b>
                <p className="small sub">{s.d}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <HelpBox />

        <motion.section className="lp-final card" {...up}>
          <h2>Ready to pull up?</h2>
          <p className="sub">It's free. Make an account in under a minute.</p>
          <a className="btn primary lg" href="/">View app <ArrowRight size={18} /></a>
        </motion.section>
      </main>

      <footer className="lp-foot tiny sub">
        <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/conduct">Code of conduct</a> · <a href="#help">Get help</a> · © {new Date().getFullYear()} ZeeT Chat™. ZeeT Chat™ and the ZeeT logo are trademarks of their creators.
      </footer>
    </div>
  )
}

const HELP: { k: string; t: string; d: string; ph: string }[] = [
  { k: 'login', t: "Can't get into your account?", d: 'Forgot your password or username, or locked out on a new phone.', ph: "What happened? e.g. I forgot my password and I'm on a new phone" },
  { k: 'invite', t: 'Need an invite or code?', d: "Can't join a room or gang, or your code doesn't work.", ph: "Which room or friend? What did it say?" },
  { k: 'bug', t: 'Something broke', d: "A screen won't load, calls drop, or something looks wrong.", ph: 'What were you doing, and what did you see?' },
  { k: 'question', t: 'Got a question?', d: 'Anything about how ZeeT works, your data, or staying safe.', ph: 'Ask away' }
]

// "Need a hand?" sends a request straight to the creators' Admin → Tickets. No account needed.
function HelpBox() {
  const [kind, setKind] = useState<string | null>(null)
  const [handle, setHandle] = useState('')
  const [contact, setContact] = useState('')
  const [msg, setMsg] = useState('')
  const [human, setHuman] = useState(false)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ ok: boolean; reason?: string } | null>(null)
  const h = HELP.find((x) => x.k === kind)
  const send = async () => {
    setBusy(true)
    const { data, error } = await sb.rpc('zt_help_request', { p_kind: kind, p_handle: handle.replace(/^@/, ''), p_contact: contact, p_message: msg })
    setRes(error ? { ok: false, reason: error.message } : data)
    setBusy(false)
  }
  return (
    <section className="lp-sec" id="help">
      <motion.h2 {...up}>Need a hand?</motion.h2>
      <p className="sub" style={{ textAlign: 'center', marginTop: -6 }}>Pick one and the ZeeT team gets it. We'll get back to you as soon as we can.</p>
      <div className="lp-grid">
        {HELP.map((x, i) => (
          <motion.button key={x.k} className={'card lp-feat lp-help ' + (kind === x.k ? 'on' : '')} {...up} transition={{ delay: i * 0.06 }} whileHover={{ y: -4 }} onClick={() => { setKind(x.k); setRes(null) }}>
            <span className="lp-ico">{x.k === 'login' ? <KeyRound size={22} /> : x.k === 'invite' ? <Users size={22} /> : x.k === 'bug' ? <Bug size={22} /> : <HelpCircle size={22} />}</span>
            <b>{x.t}</b>
            <p className="small sub">{x.d}</p>
          </motion.button>
        ))}
      </div>
      {h && (
        <motion.div className="card lp-helpform" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          {res?.ok ? (
            <div className="col center" style={{ alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={40} color="#4ade80" />
              <b>Sent! We got it.</b>
              <p className="small sub">{contact ? "We'll reach out using the contact you left." : "You didn't leave a contact, so check back in the app later."}</p>
            </div>
          ) : (
            <>
              <b>{h.t}</b>
              {kind === 'login' && <p className="small sub" style={{ margin: 0 }}>Never send us your password. We'll never ask for it.</p>}
              <input className="in" placeholder="Your ZeeT username (if you have one)" maxLength={40} value={handle} onChange={(e) => setHandle(e.target.value)} />
              <input className="in" placeholder="How can we reach you? (email, Discord, or a friend in ZeeT)" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
              <textarea className="in" rows={4} placeholder={h.ph} maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} />
              <HumanCheck onPass={() => setHuman(true)} />
              <button className="btn primary block" disabled={!human || busy || msg.trim().length < 3} onClick={send}>{busy ? 'Sending…' : 'Send to the ZeeT team'}</button>
              {res && !res.ok && <div className="small" style={{ color: '#f87171' }}>{res.reason}</div>}
            </>
          )}
        </motion.div>
      )}
    </section>
  )
}
