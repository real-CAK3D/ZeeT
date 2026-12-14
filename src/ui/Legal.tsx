import { useEffect, useRef, useState } from 'react'
import { signOutDevice } from '../lib/push'
import { COPYRIGHT } from '../lib/brand'
import { motion } from 'motion/react'
import { sb } from '../lib/supabase'
import { refreshMe, toast } from '../lib/app'
import { DOCS, DOC_TITLES, LEGAL_UPDATED, LEGAL_VERSION, LEGAL_CHANGES, MIN_AGE, type DocId } from '../lib/legal'
import { Sheet } from './kit'
import { Ico, iconize } from './icons'
import SpringCheck from '../fx/bits/SpringCheck'

const ORDER: DocId[] = ['conduct', 'terms', 'privacy']

/** one document, with its title */
export function LegalDoc({ id }: { id: DocId }) {
  const Doc = DOCS[id]
  return (
    <section className="legal" id={'legal-' + id}>
      <h2 style={{ marginTop: 0 }}>{DOC_TITLES[id]}</h2>
      <div className="tiny sub">Last updated {LEGAL_UPDATED}</div>
      <Doc />
    </section>
  )
}

/** the scroll-to-the-bottom, tick-the-box agreement */
export function AcceptRules({ onAccept, busy, title, intro, back, changes }: { onAccept: () => void; busy?: boolean; title: string; intro: string; back?: () => void; changes?: string[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [read, setRead] = useState(false)
  const [agree, setAgree] = useState(false)
  const [pct, setPct] = useState(0)
  function onScroll() {
    const el = box.current
    if (!el) return
    const p = Math.min(1, (el.scrollTop + el.clientHeight) / el.scrollHeight)
    setPct(p)
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 12) setRead(true)
  }
  useEffect(onScroll, [])
  const jump = (id: DocId) => box.current?.querySelector('#legal-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <div className="col" style={{ gap: 10 }}>
      <h2 style={{ margin: 0 }}>{iconize(title)}</h2>
      <p className="sub small" style={{ margin: 0 }}>
        {intro}
      </p>
      {changes && (
        <div className="card small legalchanges">
          <b>What's new</b>
          <ul>
            {changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="tabs">
        {ORDER.map((id) => (
          <button key={id} type="button" className="chip" onClick={() => jump(id)}>
            {DOC_TITLES[id]}
          </button>
        ))}
      </div>
      <div ref={box} className="legalbox" onScroll={onScroll} tabIndex={0} aria-label="Code of Conduct, Terms of Service and Privacy Policy">
        {ORDER.map((id) => (
          <LegalDoc key={id} id={id} />
        ))}
        <div className="center small sub" style={{ padding: '16px 0 4px' }}>
          <Ico e="✅" /> That's everything. Thanks for reading!
        
          <div className="tiny" style={{ marginTop: 6 }}>{COPYRIGHT}</div>
        </div>
      </div>
      <div className="legalprogress" aria-hidden>
        <i style={{ width: pct * 100 + '%' }} />
      </div>
      <div className={'legalcheck' + (read ? '' : ' locked')}>
        <SpringCheck
          checked={agree}
          disabled={!read}
          onChange={setAgree}
          boxSize={24}
          boxRadius={7}
          fontSize={14}
          strike="none"
          color="var(--text)"
          fillColor="var(--accent)"
          checkColor="#fff"
          ariaLabel={`I'm ${MIN_AGE} or older and agree to the rules`}
          label={
            <span style={{ fontWeight: 400 }}>
              I'm {MIN_AGE} or older, and I have read and agree to the <b>Code of Conduct</b>, <b>Terms of Service</b> and <b>Privacy Policy</b>. I won't harass, bully or use racist or hateful language. I understand my messages are saved for 90 days so staff can keep ZeeT safe.
            </span>
          }
        />
      </div>
      {!read && <div className="tiny sub"><Ico e="⬇" /> Scroll to the bottom to unlock the checkbox.</div>}
      <div className="row">
        {back && (
          <button type="button" className="btn" onClick={back}>
            Back
          </button>
        )}
        <button type="button" className="btn primary grow" disabled={!agree || !read || busy} onClick={onAccept}>
          {busy ? 'Saving…' : 'I agree'}
        </button>
      </div>
    </div>
  )
}

/** full-screen gate for people who haven't accepted the current version */
export function RulesGate({ updated }: { updated: boolean }) {
  const [busy, setBusy] = useState(false)
  async function accept() {
    setBusy(true)
    const { error } = await sb.rpc('zt_accept_terms', { p_version: LEGAL_VERSION })
    if (error) {
      setBusy(false)
      return toast(error.message, '⚠️')
    }
    await refreshMe()
    toast('Thanks! Have fun 💜', '✅')
  }
  return (
    <div className="rulesgate">
      <motion.div className="card" style={{ width: 'min(560px, 100%)', padding: 22 }} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <AcceptRules
          title={updated ? '📜 We updated our rules' : '📜 Before you hang out'}
          intro={updated ? 'Please read the new version and accept it to keep using ZeeT.' : 'ZeeT is for being kind and having fun. Please read and accept our rules.'}
          onAccept={accept}
          busy={busy}
          changes={updated ? LEGAL_CHANGES : undefined}
        />
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => signOutDevice().then(() => location.reload())}>
          I don't agree · log out
        </button>
      </motion.div>
    </div>
  )
}

/** people who already agreed once aren't blocked by updates: a small note says what changed, with links to read it */
export function RulesUpdateNote() {
  const [open, setOpen] = useState(false)
  const [doc, setDoc] = useState<DocId | null>(null)
  const [busy, setBusy] = useState(false)
  async function gotIt() {
    setBusy(true)
    await sb.rpc('zt_accept_terms', { p_version: LEGAL_VERSION })
    await refreshMe()
    setBusy(false)
    setOpen(false)
  }
  return (
    <>
      <motion.div className="rulesnote card" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <Ico e="📜" />
        <div className="grow small">
          <b>We updated our rules</b>
          <div className="tiny sub">Updated {LEGAL_UPDATED}. Nothing you need to do, but you can see what changed.</div>
        </div>
        <button className="btn sm" onClick={() => setOpen(true)}>What changed</button>
        <button className="btn sm ghost" disabled={busy} onClick={gotIt}>Got it</button>
      </motion.div>
      <Sheet open={open} onClose={() => setOpen(false)} title="What changed in our rules">
        <div className="col" style={{ gap: 10 }}>
          <div className="tiny sub">Updated {LEGAL_UPDATED}</div>
          <div className="card small legalchanges">
            <ul>
              {LEGAL_CHANGES.slice(0, 6).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div className="tabs">
            {ORDER.map((id) => (
              <button key={id} type="button" className="chip" onClick={() => setDoc(id)}>
                Read the {DOC_TITLES[id]}
              </button>
            ))}
          </div>
          <button className="btn primary" disabled={busy} onClick={gotIt}>Got it</button>
        </div>
      </Sheet>
      <LegalSheet id={doc} onClose={() => setDoc(null)} />
    </>
  )
}

/** a sheet to read one document from Settings */
export function LegalSheet({ id, onClose }: { id: DocId | null; onClose: () => void }) {
  return (
    <Sheet open={!!id} onClose={onClose} title={id ? DOC_TITLES[id] : ''}>
      {id && (
        <div className="legal">
          <div className="tiny sub">Last updated {LEGAL_UPDATED} · {COPYRIGHT}</div>
          {(() => {
            const D = DOCS[id]
            return <D />
          })()}
        </div>
      )}
    </Sheet>
  )
}

/** the public pages: /terms, /privacy, /conduct */
export function LegalPage({ id }: { id: DocId }) {
  return (
    <div className="main fullpage" style={{ position: 'relative', zIndex: 1 }}>
      <div className="card" style={{ maxWidth: 760, margin: '24px auto', padding: 26 }}>
        <div className="row" style={{ marginBottom: 12 }}>
          <img src="/icon-192.png" alt="" style={{ width: 40, borderRadius: 10 }} />
          <b className="gradtext" style={{ fontSize: '1.4em' }}>
            ZeeT
          </b>
          <span className="grow" />
          {ORDER.filter((d) => d !== id).map((d) => (
            <a key={d} className="chip" href={'/' + d}>
              {DOC_TITLES[d]}
            </a>
          ))}
        </div>
        <LegalDoc id={id} />
        <a className="btn primary" href="/" style={{ marginTop: 20 }}>
          Open ZeeT
        </a>
      </div>
    </div>
  )
}
