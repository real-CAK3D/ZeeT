import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { createProfile } from '../lib/app'
import { sb } from '../lib/supabase'
import { config } from '../lib/roles'
import { LEGAL_VERSION } from '../lib/legal'
import { AcceptRules } from '../ui/Legal'
import { AgeForm } from '../ui/AgeCheck'
import { Ico } from '../ui/icons'
import { Avatar, COLORS, EMOJIS, Toggle, confetti } from '../ui/kit'
import { HumanCheck } from '../ui/HumanCheck'

export default function Onboarding() {
  const [step, setStep] = useState(0)
  const welcome = config.use((c) => c.welcome)
  const [agreed, setAgreed] = useState(false)
  const [name, setName] = useState('')
  const [handle, setHandle] = useState('')
  const [avatar, setAvatar] = useState('😎')
  const [color, setColor] = useState(COLORS[0])
  const [born, setBorn] = useState('')
  const [showBday, setShowBday] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [human, setHuman] = useState(false)
  const h = (handle || name).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20)
  // private beta: is there a spot left?
  const [beta, setBeta] = useState<{ beta: boolean; open: boolean; testers?: number; cap?: number; ends?: string } | null>(null)
  useEffect(() => {
    sb.rpc('zt_beta_status').then(({ data }) => data && setBeta(data))
  }, [])
  const full = !!beta?.beta && !beta.open && !localStorage.getItem('zeet:beta-pass')

  async function finish() {
    setBusy(true)
    setErr('')
    try {
      await createProfile({ handle: h, display_name: name.trim(), avatar, color, birthday: showBday && born ? '2000' + born.slice(4) : null }, LEGAL_VERSION)
      // save the username + password so this account works on any device
      const r = await sb.rpc('zt_set_login', { p_username: h, p_password: pw, p_current: null })
      if (r.error) throw r.error
      confetti({ count: 200, style: 'fireworks' })
    } catch (e: any) {
      setErr(e.message?.includes('duplicate') ? 'That username is taken. Try another.' : e.message)
      setStep(1)
    }
    setBusy(false)
  }

  return (
    <div className="main fullpage" style={{ position: 'relative', zIndex: 1 }}>
      <motion.div key={step} className="card" style={{ width: 'min(440px, 100%)', padding: 26 }} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }}>
        {step === 0 && (
          <div className="col center" style={{ alignItems: 'center' }}>
            <img src="/icon-192.png" alt="ZeeT" style={{ width: 110, borderRadius: 26, boxShadow: '0 0 40px #b026ff88' }} />
            <h1 style={{ marginTop: 14 }}>
              Welcome to <span className="gradtext">ZeeT Chat</span><sup className="tm">™</sup>
            </h1>
            <p className="sub">{welcome}</p>
            {beta?.beta && !full && (
              <div className="betapill">
                <Ico e="🧪" /> Private beta · {Math.max(0, (beta.cap || 5) - (beta.testers || 0))} of {beta.cap || 5} tester spots left. Testers get the <b>Beta Tester</b> and <b>Day One</b> badges.
              </div>
            )}
            {full ? (
              <div className="card betafull">
                <b><Ico e="🧪" /> ZeeT is in a private beta</b>
                <p className="small sub" style={{ margin: '6px 0 0' }}>
                  All the tester spots are taken right now. It opens to everyone {beta?.ends ? 'on ' + new Date(beta.ends).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }) : 'soon'}. Come back then!
                </p>
              </div>
            ) : (
              <button className="btn primary block" onClick={() => setStep(!born ? 6 : agreed ? 1 : 5)}>
                Wsg, let's go →
              </button>
            )}
            <button className="btn ghost block" onClick={() => setStep(9)}>
              I already have an account · Log in
            </button>
            <div className="tiny sub" style={{ marginTop: 6 }}>
              <a href="/conduct" target="_blank">Code of Conduct</a> · <a href="/terms" target="_blank">Terms</a> · <a href="/privacy" target="_blank">Privacy</a> · <a href="/home#help">Can't get in? Get help</a>
            </div>
          </div>
        )}
        {step === 6 && <AgeForm back={() => setStep(0)} onOk={(b) => { setBorn(b); setStep(agreed ? 1 : 5) }} />}
        {step === 5 && (
          <AcceptRules
            title="Our rules"
            intro="ZeeT is for being kind and having fun. Read these, then tick the box to make your account."
            back={() => setStep(0)}
            onAccept={() => {
              setAgreed(true)
              setStep(1)
            }}
          />
        )}
        {step === 9 && <LoginForm onBack={() => setStep(0)} />}
        {step === 1 && (
          <div className="col">
            <h2 style={{ marginTop: 0 }}>What should the gang call you?</h2>
            <input className="in" placeholder="Your name" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <label className="sub small">Username (the gang can add you with it)</label>
            <input className="in" placeholder={h || 'username'} value={handle} onChange={(e) => setHandle(e.target.value)} />
            <div className="tiny sub">@{h || '...'} · 3–20 letters, numbers or _</div>
            <label className="sub small">Password (you'll use it to log in on any phone)</label>
            <input className="in" type="password" placeholder="At least 8 characters" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <input className="in" type="password" placeholder="Type it again" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            {pw.length > 0 && pw.length < 8 && <div className="tiny" style={{ color: 'var(--danger)' }}>Needs {8 - pw.length} more characters</div>}
            {pw2.length > 0 && pw !== pw2 && <div className="tiny" style={{ color: 'var(--danger)' }}>The passwords don't match</div>}
            <HumanCheck onPass={() => setHuman(true)} />
            {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
            <button className="btn primary block" disabled={!name.trim() || h.length < 3 || pw.length < 8 || pw !== pw2 || !human} onClick={() => setStep(2)}>
              Next
            </button>
          </div>
        )}
        {step === 2 && (
          <div className="col">
            <h2 style={{ marginTop: 0 }}>Pick your drip</h2>
            <div className="row" style={{ justifyContent: 'center', margin: '6px 0' }}>
              <motion.div key={avatar + color} initial={{ scale: 0.6, rotate: -20 }} animate={{ scale: 1, rotate: 0 }}>
                <Avatar emoji={avatar} color={color} size={96} />
              </motion.div>
            </div>
            <div className="grid3" style={{ gridTemplateColumns: 'repeat(8, 1fr)', gap: 6 }}>
              {EMOJIS.map((e) => (
                <button key={e} className="iconbtn" style={{ width: '100%', aspectRatio: '1', height: 'auto', outline: e === avatar ? '2px solid var(--accent)' : 'none' }} onClick={() => setAvatar(e)}>
                  {e}
                </button>
              ))}
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              {COLORS.map((c) => (
                <button key={c} onClick={() => setColor(c)} style={{ width: 32, height: 32, borderRadius: '50%', background: c, outline: c === color ? '3px solid var(--text)' : 'none', outlineOffset: 2 }} aria-label={c} />
              ))}
            </div>
            <div className="row small">
              <span className="grow">Show my birthday on my profile (month and day only) <Ico e="🎂" /></span>
              <Toggle on={showBday} onChange={setShowBday} label="Show my birthday" />
            </div>
            <div className="row">
              <button className="btn" onClick={() => setStep(1)}>
                Back
              </button>
              <button className="btn primary grow" disabled={busy} onClick={finish}>
                {busy ? 'Cooking…' : 'Pull up'}
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  )
}

/** username + password sign-in for people who set a password on another device */
export function LoginForm({ onBack }: { onBack?: () => void }) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function login(e?: React.FormEvent) {
    e?.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const { data: email, error } = await sb.rpc('zt_login_email', { p_username: user.replace(/^@/, '') })
      if (error) throw error
      if (!email) throw new Error(`No account called @${user.replace(/^@/, '').trim().toLowerCase()}. Check the spelling, or go back and make a new one.`)
      const r = await sb.auth.signInWithPassword({ email, password: pass })
      if (r.error) throw new Error('Wrong username or password')
      location.reload()
    } catch (e: any) {
      setErr(e.message || 'Could not log in')
      setBusy(false)
    }
  }
  return (
    <form className="col" onSubmit={login}>
      <h2 style={{ marginTop: 0 }}>Log in</h2>
      <input className="in" placeholder="Username" autoComplete="username" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} autoFocus />
      <input className="in" type="password" placeholder="Password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
      <div className="row">
        {onBack && (
          <button type="button" className="btn" onClick={onBack}>
            Back
          </button>
        )}
        <button className="btn primary grow" disabled={busy || user.trim().length < 3 || pass.length < 6}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </div>
      <div className="tiny sub">Use the username and password you made when you signed up (or set in Settings → Account).</div>
    </form>
  )
}
