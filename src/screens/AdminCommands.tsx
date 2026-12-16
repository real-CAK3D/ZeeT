// Official bot commands (the ZeeT pack). Admins propose, a creator approves before anyone can use one.
// Room mods can still switch any of them off in their own room.
import { useEffect, useState } from 'react'
import { app, toast } from '../lib/app'
import { sb } from '../lib/supabase'
import { dropCustomCache } from '../lib/commands'
import { busyClick } from '../ui/kit'
import { Ico } from '../ui/icons'

type OCmd = { id: number; name: string; kind: 'reply' | 'counter'; template: string; about: string; status: 'pending' | 'approved' | 'rejected' | 'retired'; preset: boolean; uses: number; by: string | null; at: string }

export function CommandsAdmin() {
  const me = app.use((s) => s.me)!
  const boss = (me.roles || []).includes('creator') || me.app_role === 'creator'
  const [list, setList] = useState<OCmd[]>([])
  const [err, setErr] = useState('')
  const [name, setName] = useState('')
  const [tpl, setTpl] = useState('')
  const [about, setAbout] = useState('')
  const load = () =>
    sb.rpc('zt_ocmd_list').then(({ data, error }) => {
      if (error) setErr(error.message)
      else setList((data as OCmd[]) || [])
    })
  useEffect(() => {
    load()
  }, [])
  const propose = async () => {
    const { data, error } = await sb.rpc('zt_ocmd_propose', { p_name: name, p_kind: /\{count\}/.test(tpl) ? 'counter' : 'reply', p_template: tpl, p_about: about })
    const r = data as { ok: boolean; reason?: string; status?: string } | null
    if (error || !r?.ok) return toast(error?.message || r?.reason || 'Could not save it', '⚠️')
    toast(r.status === 'approved' ? `/${name} is live for everyone` : `/${name} is waiting for a creator to approve it`, '🤖')
    setName('')
    setTpl('')
    setAbout('')
    dropCustomCache()
    load()
  }
  const review = async (c: OCmd, status: OCmd['status']) => {
    const { error } = await sb.rpc('zt_ocmd_review', { p_id: c.id, p_status: status })
    if (error) return toast(error.message, '⚠️')
    dropCustomCache()
    load()
  }
  if (err) return <div className="card" style={{ color: 'var(--danger)' }}>{err}</div>
  const pending = list.filter((c) => c.status === 'pending')
  const rest = list.filter((c) => c.status !== 'pending')
  return (
    <>
      <div className="card">
        <h3 style={{ marginTop: 0 }}><Ico e="🤖" /> Official commands</h3>
        <div className="small sub">
          These work for everyone, in every chat and room. Admins can add them, but a creator has to approve each one before anybody can use it.
          Room mods can switch any of them off in their room. People's own commands stay private to them.
        </div>
        <label className="slbl">New command</label>
        <div className="row" style={{ gap: 8 }}>
          <span className="sub">/</span>
          <input className="in" style={{ width: 120 }} placeholder="highfive" value={name} maxLength={16} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} />
          <input className="in grow" placeholder="Short description" value={about} maxLength={120} onChange={(e) => setAbout(e.target.value)} />
        </div>
        <input className="in" style={{ marginTop: 8 }} placeholder="{me} high-fived {target}. W" value={tpl} maxLength={300} onChange={(e) => setTpl(e.target.value)} />
        <div className="tiny sub" style={{ marginTop: 4 }}>
          Use <code>{'{me}'}</code> <code>{'{target}'}</code> <code>{'{num:1-100}'}</code> <code>{'{pick:a|b|c}'}</code> <code>{'{coin}'}</code> <code>{'{count}'}</code>
        </div>
        <button className="btn primary" style={{ marginTop: 8, width: '100%' }} disabled={name.length < 2 || !tpl.trim()} onClick={busyClick(propose)}>
          {boss ? 'Add it (live right away)' : 'Send for approval'}
        </button>
      </div>

      {pending.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Waiting for approval ({pending.length})</h3>
          {pending.map((c) => (
            <div key={c.id} className="cmd-switch cmd-wait">
              <div className="grow" style={{ minWidth: 0 }}>
                <b>/{c.name}</b> <span className="sub small">{c.about} · by {c.by || 'someone'}</span>
                <div className="small">{c.template}</div>
              </div>
              {boss ? (
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn sm" onClick={busyClick(() => review(c, 'rejected'))}>Reject</button>
                  <button className="btn sm primary" onClick={busyClick(() => review(c, 'approved'))}>Approve</button>
                </div>
              ) : (
                <span className="ocmd-status pending">waiting</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>All commands</h3>
        {rest.map((c) => (
          <div key={c.id} className="cmd-switch">
            <div className="grow" style={{ minWidth: 0 }}>
              <b>/{c.name}</b> <span className={'ocmd-status ' + c.status}>{c.status}</span> <span className="sub small">· used {c.uses}x{c.preset ? ' · starter pack' : ''}</span>
              <div className="tiny sub ellipsis">{c.template}</div>
            </div>
            {boss && c.status === 'approved' && <button className="btn sm" onClick={busyClick(() => review(c, 'retired'))}>Retire</button>}
            {boss && c.status !== 'approved' && <button className="btn sm" onClick={busyClick(() => review(c, 'approved'))}>Bring back</button>}
          </div>
        ))}
      </div>
    </>
  )
}
