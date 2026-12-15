// "Report a bug": one tap, and the ticket already says which version and which screen it happened on.
import { useState } from 'react'
import { app, go, toast } from '../lib/app'
import { sb } from '../lib/supabase'
import { settings } from '../lib/settings'
import { VERSION, BUILD, COMMIT } from '../lib/updates'
import { createStore } from '../lib/store'
import { openTicket } from './Support'
import { Sheet, compressImage } from './kit'
import { Ico } from './icons'
import { IdeaForm } from './Ideas'

// remember the last few errors, so a bug report can include them
const recent: string[] = []
const remember = (m: string) => {
  recent.push(new Date().toISOString().slice(11, 19) + ' ' + m.slice(0, 300))
  if (recent.length > 15) recent.shift()
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => remember(e.message || String(e.error)))
  window.addEventListener('unhandledrejection', (e) => remember('promise: ' + (e.reason?.message || String(e.reason))))
}

export const bugSheet = createStore({ open: false, mode: 'bug' as 'bug' | 'idea' })
export const openBugReport = () => bugSheet.set({ open: true, mode: 'bug' })
export const openIdea = () => bugSheet.set({ open: true, mode: 'idea' })

/** what screen the person is looking at, in plain words */
function screenInfo() {
  const s = app.get()
  const st = settings.get()
  const sheet = document.querySelector('.sheet h2, .sheet h3')?.textContent?.trim()
  return {
    tab: s.tab,
    dm_open: !!s.openDM,
    in_room: s.activeRoom ? `${s.activeRoom.name} (${s.activeRoom.mode})` : null,
    sheet_open: sheet || null,
    profile_card_open: !!document.querySelector('.pcard-wrap'),
    path: location.pathname,
    viewport: `${innerWidth}x${innerHeight} @${devicePixelRatio}x`,
    standalone: matchMedia('(display-mode: standalone)').matches,
    online: navigator.onLine,
    look: `${st.palette}/${st.style}/${st.background}${st.animations === false ? ' (animations off)' : ''}`
  }
}

export function BugButton({ inCall }: { inCall?: boolean }) {
  return (
    <button className={'bugfab' + (inCall ? ' incall' : '')} data-help-ui aria-label="Report a bug" title="Report a bug" onClick={openBugReport}>
      <Ico e="🐞" />
    </button>
  )
}

export function BugSheet() {
  const { open, mode } = bugSheet.use()
  const me = app.use((s) => s.me)
  const [text, setText] = useState('')
  const [shot, setShot] = useState<Blob | null>(null)
  const [info, setInfo] = useState<ReturnType<typeof screenInfo> | null>(null)
  const [busy, setBusy] = useState(false)
  if (open && !info) setInfo(screenInfo()) // snapshot the screen as it was when the bug button was tapped
  const close = () => {
    bugSheet.set({ open: false, mode: 'bug' })
    setInfo(null)
    setText('')
    setShot(null)
  }
  if (!me) return null
  async function send() {
    if (text.trim().length < 5) return toast('Say a few words about what went wrong', '🐞')
    setBusy(true)
    try {
      let shotUrl: string | null = null
      if (shot) {
        const path = `${me!.id}/bug-${Date.now()}.jpg`
        const { error } = await sb.storage.from('zeet-media').upload(path, shot, { contentType: 'image/jpeg' })
        if (!error) shotUrl = sb.storage.from('zeet-media').getPublicUrl(path).data.publicUrl
      }
      const bug = { version: VERSION, build: BUILD, commit: COMMIT, ...info, device: navigator.userAgent, errors: recent.slice(), screenshot: shotUrl }
      await openTicket('bug', `Bug on ${info?.tab || 'app'}: ${text.trim().slice(0, 60)}`, text.trim(), null, { bug })
      toast('Thanks! Bug sent to the team. Follow it in Settings → Support.', '🐞')
      close()
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
    setBusy(false)
  }
  return (
    <Sheet open={open} onClose={close} title={mode === 'idea' ? '🐛 Got an idea?' : '🐞 Report a bug'}>
      <div className="seg" style={{ marginBottom: 10 }} role="tablist">
        <button role="tab" aria-selected={mode === 'bug'} className={mode === 'bug' ? 'on' : ''} onClick={() => bugSheet.set({ open: true, mode: 'bug' })}><Ico e="🐞" /> Bug</button>
        <button role="tab" aria-selected={mode === 'idea'} className={mode === 'idea' ? 'on' : ''} onClick={() => bugSheet.set({ open: true, mode: 'idea' })}><Ico e="🐛" /> Idea</button>
      </div>
      {mode === 'idea' ? (
        <div className="col">
          <IdeaForm onDone={close} />
          <div className="tiny sub">Ideas also show up in the suggestions board on the ZeeT Chat Discord.</div>
          <button className="btn ghost sm" onClick={() => { close(); sessionStorage.setItem('zeet:settings-sec', 'ideas'); go('settings'); window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'ideas' })) }}>See all ideas and vote</button>
        </div>
      ) : (
      <div className="col">
        <textarea className="in" rows={4} maxLength={2000} placeholder="What happened? What did you expect?" value={text} onChange={(e) => setText(e.target.value)} />
        <label className="btn ghost sm" style={{ alignSelf: 'flex-start' }}>
          {shot ? <><Ico e="✅" /> Screenshot added</> : <><Ico e="📷" /> Add a screenshot (optional)</>}
          <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setShot(await compressImage(f, 1400)) }} />
        </label>
        <div className="tiny sub bug-attached">
          Attached automatically: ZeeT {VERSION} ({BUILD}{COMMIT ? ' · ' + COMMIT.slice(0, 7) : ''}) · screen <b>{info?.tab}</b>
          {info?.in_room ? ` · in ${info.in_room}` : ''}
          {info?.sheet_open ? ` · “${info.sheet_open}” open` : ''} · {info?.viewport} · your device type{recent.length ? ` · ${recent.length} recent error${recent.length > 1 ? 's' : ''}` : ''}
        </div>
        <button className="btn primary" disabled={busy} onClick={send}>
          {busy ? 'Sending…' : 'Send bug report'}
        </button>
        <div className="tiny sub">What you type here also shows up in the bug-reports board on the ZeeT Chat Discord with your display name. Your device info and screenshot stay private.</div>
      </div>
      )}
    </Sheet>
  )
}
