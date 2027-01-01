// Chat backup screens: the card in Chats and Settings, turning it on, and getting chats back on a new phone.
import { useEffect, useState } from 'react'
import { CloudUpload, CloudDownload, Copy, RefreshCw, KeyRound, Trash2, Wand2 } from 'lucide-react'
import { app, copyText, go, toast } from '../lib/app'
import { backup, changePassword, makePassword, removeBackup, restoreBackup, runBackup, setupBackup, weakPassword } from '../lib/backup'
import { settings } from '../lib/settings'
import { Sheet } from './kit'
import { Ico } from './icons'

const flag = (k: string) => ({ get: () => localStorage.getItem('zeet:' + k) || '', set: (v: string) => localStorage.setItem('zeet:' + k, v) })
const skipped = flag('backup-skip') // the backup this device said "not now" to
const nudged = flag('backup-nudge')

const size = (b: number) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1) + ' MB')
const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const open = (sheet: 'setup' | 'restore' | 'password') => backup.set({ sheet })
const oops = (e: any) => toast(e?.message || "We're cooked. Try again?", '⚠️')

/** Settings > Data: everything about the backup */
export function BackupSec() {
  const b = backup.use()
  const me = app.use((s) => s.me)!
  const saver = settings.use((s) => s.dataSaver)
  if (!b.ready) return <div className="card bkcard"><b>Chat backup</b><div className="tiny sub">Checking… you need to be online for this.</div></div>
  const off = () => {
    if (!confirm('Delete your whole chat backup? The chats on this phone stay, but a new phone won\'t be able to get them back.')) return
    removeBackup().then(() => toast('Backup deleted', '🗑️'), oops)
  }
  return (
    <div className="card bkcard">
      <div className="row" style={{ gap: 12 }}>
        <span className="bk-ic"><CloudUpload size={20} /></span>
        <div className="grow" style={{ minWidth: 0 }}>
          <b>Chat backup</b>
          <div className="tiny sub">
            {!b.row ? 'Off. If you lose this phone, your DMs are gone.' : !b.on ? 'Your account has a backup. Unlock it to get your chats on this phone.' : b.row.updated_at ? `On. Last backup ${when(b.row.updated_at)}, ${size(b.row.bytes)} of 50 MB` : 'On. First backup coming up.'}
          </div>
        </div>
      </div>
      {!!b.busy && <div className="small" role="status">{b.progress || (b.busy === 'restore' ? 'Bringing your chats back…' : 'Backing up…')}</div>}
      {!!b.error && !b.busy && <div className="tiny" style={{ color: 'var(--danger)' }}>Last backup didn't finish: {b.error}. It tries again by itself.</div>}
      {b.full && <div className="tiny sub">Backup is full for photos. Messages still back up, just not the oldest photos.</div>}
      {b.on && saver && <div className="tiny sub">Data saver is on, so photos and voice notes wait until you turn it off.</div>}
      {!b.row ? (
        me.has_login ? (
          <button className="btn primary wrapbtn" onClick={() => open('setup')}><Ico i={CloudUpload} /> Turn on backup</button>
        ) : (
          <>
            <div className="tiny sub">First set a login password, so you can get into your account from a new phone.</div>
            <button className="btn primary wrapbtn" onClick={() => window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'account' }))}><Ico i={KeyRound} /> Set a login password</button>
          </>
        )
      ) : !b.on ? (
        <button className="btn primary wrapbtn" onClick={() => open('restore')}><Ico i={CloudDownload} /> Get my chats back</button>
      ) : (
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn sm" disabled={!!b.busy} onClick={() => runBackup().then(() => toast('Backed up', '✅'), oops)}><Ico i={RefreshCw} /> Back up now</button>
          <button className="btn sm" disabled={!!b.busy} onClick={() => open('password')}><Ico i={KeyRound} /> Change password</button>
          <button className="btn sm ghost" disabled={!!b.busy} onClick={off} style={{ color: 'var(--danger)' }}><Ico i={Trash2} /> Delete backup</button>
        </div>
      )}
    </div>
  )
}

/** top of Chats: only when there's something to do */
export function BackupNudge({ hasChats }: { hasChats: boolean }) {
  const b = backup.use()
  const me = app.use((s) => s.me)
  const [hide, setHide] = useState(!!nudged.get())
  if (!b.ready || b.on || !me) return null
  const restore = !!b.row
  if (!restore && (hide || !hasChats)) return null
  const start = () => {
    if (restore) return open('restore')
    if (me.has_login) return open('setup')
    sessionStorage.setItem('zeet:settings-sec', 'data')
    go('settings')
  }
  return (
    <div className="card bkcard">
      <div className="row" style={{ gap: 12 }}>
        <span className="bk-ic">{restore ? <CloudDownload size={20} /> : <CloudUpload size={20} />}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <b>{restore ? 'Your chats are backed up' : "Don't lose your chats"}</b>
          <div className="tiny sub">{restore ? 'Type your backup password to bring them to this phone.' : 'Turn on backup and a new phone gets your DMs back.'}</div>
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn sm primary" onClick={start}>{restore ? 'Get my chats back' : 'Turn on backup'}</button>
        {!restore && <button className="btn sm ghost" onClick={() => { nudged.set('1'); setHide(true) }}>Not now</button>}
      </div>
    </div>
  )
}

function PwInput({ value, onChange, label, auto }: { value: string; onChange: (v: string) => void; label: string; auto?: boolean }) {
  return <input className="in" type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} autoFocus={auto} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={100} />
}

/** pick (or make) a backup password, with the warning that nobody can reset it */
function NewPassword({ cur, busy, save }: { cur?: boolean; busy: boolean; save: (pw: string, current: string) => void }) {
  const [old, setOld] = useState('')
  const [pw, setPw] = useState('')
  const [kept, setKept] = useState(false)
  const bad = weakPassword(pw)
  return (
    <div className="col" style={{ gap: 12 }}>
      {cur && <PwInput value={old} onChange={setOld} label="Backup password now" auto />}
      <PwInput value={pw} onChange={(v) => { setPw(v); setKept(false) }} label={cur ? 'New backup password' : 'Backup password'} />
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn sm" onClick={() => { setPw(makePassword()); setKept(false) }}><Ico i={Wand2} /> Make one for me</button>
        {pw && <button className="btn sm" onClick={() => copyText(pw, 'Backup password copied')}><Ico i={Copy} /> Copy</button>}
      </div>
      {pw && bad && <div className="tiny" style={{ color: 'var(--danger)' }}>{bad}</div>}
      <div className="bk-warn small"><b>Write it down somewhere that isn't this phone.</b> Nobody can reset it, not even ZeeT staff. Don't use your login password.</div>
      <label className="row" style={{ gap: 10 }}>
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} /> <span className="small">I saved my backup password</span>
      </label>
      <button className="btn primary block" disabled={busy || !!bad || !kept || (cur && !old)} onClick={() => save(pw, old)}>{busy ? 'One sec…' : cur ? 'Change password' : 'Turn on backup'}</button>
    </div>
  )
}

function Restore({ close }: { close: () => void }) {
  const b = backup.use()
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const busy = b.busy === 'restore'
  const go_ = async () => {
    setErr('')
    try {
      const n = await restoreBackup(pw)
      toast(n ? `${n.toLocaleString()} message${n === 1 ? '' : 's'} back. W` : 'Backup unlocked, you already had every message', '✅')
      close()
    } catch (e: any) {
      setErr(e?.message || "We're cooked. Try again?")
    }
  }
  const over = async () => {
    if (!confirm('Forgot it? Nobody can open that backup without the password. Delete it for good and start a new one from the chats on this phone?')) return
    try {
      await removeBackup()
      open('setup')
    } catch (e) {
      oops(e)
    }
  }
  return (
    <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); go_() }}>
      <div className="small sub">{b.row?.updated_at ? `Last backup ${when(b.row.updated_at)}. ` : ''}Type the backup password you picked (not your login password). Chats already on this phone stay.</div>
      <PwInput value={pw} onChange={setPw} label="Backup password" auto />
      {err && <div className="small" style={{ color: 'var(--danger)' }} role="alert">{err}</div>}
      <button className="btn primary block" disabled={busy || !pw.trim()}>{busy ? b.progress || 'One sec…' : 'Get my chats back'}</button>
      <button type="button" className="btn ghost block" disabled={busy} onClick={close}>Not now</button>
      <button type="button" className="btn ghost sm wrapbtn" disabled={busy} onClick={over}>Forgot it? Start over</button>
    </form>
  )
}

export function BackupHost() {
  const b = backup.use()
  const locked = app.use((s) => s.locked)
  // a phone that doesn't have the chats yet: offer them once
  useEffect(() => {
    if (b.ready && b.row && !b.on && !b.busy && !locked && skipped.get() !== b.row.id && !b.sheet) open('restore')
  }, [b.ready, b.row?.id, b.on, locked])
  const close = () => {
    if (b.sheet === 'restore' && b.row) skipped.set(b.row.id)
    backup.set({ sheet: '' })
  }
  const setup = (pw: string) => setupBackup(pw).then(() => { backup.set({ sheet: '' }); toast('Backup is on. Your chats are safe', '✅') }, (e) => {
    if (backup.get().on) backup.set({ sheet: '' }) // it's on, only the first upload failed: it tries again by itself
    oops(e)
  })
  const change = (pw: string, old: string) => changePassword(old, pw).then(() => { backup.set({ sheet: '' }); toast('Backup password changed', '🔑') }, oops)
  const busy = !!b.busy
  return (
    <>
      <Sheet open={b.sheet === 'setup'} onClose={close} title="Turn on chat backup" portal>
        <div className="small sub" style={{ marginBottom: 12 }}>Your DMs, photos and voice notes get locked on this phone, then saved. Only your backup password opens them. It keeps itself up to date. Disappearing messages are never backed up.</div>
        {b.sheet === 'setup' && <NewPassword busy={busy} save={setup} />}
      </Sheet>
      <Sheet open={b.sheet === 'password'} onClose={close} title="Change backup password" portal>{b.sheet === 'password' && <NewPassword cur busy={busy} save={change} />}</Sheet>
      <Sheet open={b.sheet === 'restore'} onClose={close} title="Get your chats back" portal>{b.sheet === 'restore' && <Restore close={close} />}</Sheet>
    </>
  )
}
