// The Bot Studio: edit your bot's ZeeTScript files, test them right here, import templates, send them for a check.
import { useBack } from '../lib/back'
// Creators also get the Review tab for versions waiting to go live.
import { useEffect, useMemo, useRef, useState } from 'react'
import { X, FilePlus2, Save, Play, Trash2, Send, BookOpen, FolderOpen, Package, Database, ShieldCheck, FileCode2, ChevronRight, Power, RotateCcw, Copy, DoorOpen } from 'lucide-react'
import { run, checkFile, parseMeta, BLOCKS, LIMITS, NAME_RE, fileKind, type ZtsFile, type ZtsOut } from '../lib/zts/engine'
import { TEMPLATES, type Template } from '../lib/zts/templates'
import { studioMine, studioSave, studioDelete, studioImport, studioSubmit, studioPull, studioMemory, studioWipe, releaseQueue, releaseReview, dropRoomZts, openReviewRoom, type Mine, type ReleaseReview } from '../lib/zts/client'
import { openZtsDocs } from '../lib/zts/slash'
import { app, toast, copyText } from '../lib/app'
import { myBot } from '../lib/commands'
import { BotAvatar } from './Slash'
import { ZTS_ICONS } from './ZtsCard'

type Tab = 'files' | 'templates' | 'memory' | 'review'
const FOLDERS = [
  { dir: 'commands', about: 'Slash commands people type, like /hello' },
  { dir: 'buttons', about: 'What happens when a button, menu or form is used' },
  { dir: 'events', about: 'join.zts (someone joins) and message.zts (chat triggers)' },
  { dir: 'lib', about: 'Shared bits you pull in with {use:name}' }
] as const
const STARTERS: Record<string, string> = {
  commands: '---\nabout: What this command does\nicon: sparkles\n---\nHey {me}! ',
  buttons: '{me} tapped the button! ',
  events: '',
  lib: ''
}
const EVENT_STARTERS: Record<string, string> = {
  'events/join.zts': '{cardtitle:Welcome to {room}!}\nEveryone say hi to {me}!',
  'events/message.zts': '---\ntriggers: gm, good morning\nmatch: word\n---\nGM {me}!'
}

function useCreator() {
  const roles = app.get().me?.roles || []
  return roles.includes('creator') || roles.includes('owner')
}

export function ZtsStudio() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('files')
  const [mine, setMine] = useState<Mine | null>(null)
  const [cur, setCur] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [saved, setSaved] = useState('')
  const [bot, setBot] = useState<{ name: string; face: string } | null>(null)
  const creator = useCreator()

  useEffect(() => {
    const o = async (e: Event) => {
      const f = (e as CustomEvent).detail?.file
      // your own bot has to be unlocked first; creators can still open it to check other people's bots
      const b = await myBot(true).catch(() => null)
      if (b?.locked && !useCreator()) {
        toast('Unlock your own bot first: get its Bot Room key in the Swag shop', '🔑')
        window.dispatchEvent(new CustomEvent('zeet:bot'))
        return
      }
      await load(f)
      if (b?.locked) setTab('review')
      setOpen(true)
    }
    const c = () => setOpen(false)
    window.addEventListener('zeet:zts-studio', o)
    window.addEventListener('zeet:zts-studio-close', c)
    return () => { window.removeEventListener('zeet:zts-studio', o); window.removeEventListener('zeet:zts-studio-close', c) }
  }, [])
  const load = async (pick?: string) => {
    try {
      const m = await studioMine()
      setMine(m)
      const b = await myBot(true).catch(() => null)
      if (b) setBot({ name: b.name, face: b.face })
      const want = pick && m.files.find((f) => f.path === pick) ? pick : cur && m.files.find((f) => f.path === cur) ? cur : m.files[0]?.path || null
      openFile(want, m)
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  const openFile = (path: string | null, m = mine) => {
    const f = m?.files.find((x) => x.path === path)
    setCur(f ? f.path : null)
    setBody(f?.body || '')
    setSaved(f?.body || '')
    setTab('files')
  }
  const dirty = body !== saved
  const close = () => {
    if (dirty && !confirm('You have changes that aren\'t saved. Close anyway?')) return
    setOpen(false)
  }
  useBack(open, () => { if (!document.querySelector('.zts-docs')) close() })
  // Esc / phone Back closes the Studio like every other screen (the docs close first if they're on top)
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.zts-docs')) return
      close()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const save = async () => {
    if (!cur) return
    try {
      await studioSave(cur, body)
      setSaved(body)
      setMine((m) => m && { ...m, files: m.files.map((f) => (f.path === cur ? { ...f, body } : f)) })
      toast('Bet, saved.', '💾')
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  const newFile = async (dir: string) => {
    if (dirty && !confirm('Save or drop your changes first. Drop them?')) return
    let path: string
    if (dir === 'events') {
      const which = prompt('Which event? Type join (someone joins the room) or message (chat triggers)', 'join')
      if (!which) return
      if (!/^(join|message)$/.test(which.trim().toLowerCase())) return toast('Events are join or message', '⚠️')
      path = 'events/' + which.trim().toLowerCase() + '.zts'
    } else {
      const name = prompt(`Name for the new ${dir === 'commands' ? 'command (what people type after /)' : dir.slice(0, -1) + ' file'}`, '')
      if (!name) return
      const n = name.trim().toLowerCase().replace(/^\//, '').replace(/\.zts$/, '')
      if (!NAME_RE.test(n)) return toast('Use small letters, numbers, - or _ (24 max)', '⚠️')
      path = dir + '/' + n + '.zts'
    }
    if (mine?.files.some((f) => f.path === path)) return openFile(path)
    const start = EVENT_STARTERS[path] ?? STARTERS[dir]
    try {
      await studioSave(path, start)
      const m = await studioMine()
      setMine(m)
      openFile(path, m)
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  const del = async () => {
    if (!cur || !confirm(`Delete ${cur}? This can't be undone.`)) return
    await studioDelete(cur)
    const m = await studioMine()
    setMine(m)
    openFile(m.files[0]?.path || null, m)
  }
  const submit = async () => {
    if (dirty) await save()
    const r = await studioSubmit()
    if (r.ok) {
      toast('Sent! A creator will check it soon', '📨')
      load()
    } else {
      setProblems(r.problems || [])
      toast(r.reason || 'Could not send it', '⚠️')
    }
  }
  const [problems, setProblems] = useState<{ path: string; errors: string[] }[]>([])

  const files = mine?.files || []
  const status = mine?.latest
  const stLabel = !status ? 'Draft' : status.status === 'pending' ? 'Waiting for a check' : status.status === 'live' ? 'Live' : status.status === 'declined' ? 'Needs changes' : mine?.live ? 'Live' : 'Draft'
  const stCls = !status ? 'draft' : status.status === 'pending' ? 'wait' : status.status === 'declined' ? 'bad' : mine?.live ? 'live' : 'draft'
  const liveDiff = useMemo(() => {
    const live = new Map((mine?.live?.files || []).map((f) => [f.path, f.body]))
    return (p: string, b: string) => (!mine?.live ? '' : !live.has(p) ? 'new' : live.get(p) !== b ? 'changed' : '')
  }, [mine])

  if (!open) return null
  return (
    <div className="zts-screen" role="dialog" aria-label="Bot Studio">
      <header className="zts-top">
        {bot && <BotAvatar face={bot.face} size={30} />}
        <div className="grow">
          <b>{bot?.name || 'Your bot'} · Studio</b>
          <div className="sub small">ZeeTScript (ZTS) · <span className={'zts-st ' + stCls}>{stLabel}</span>{status?.status === 'declined' && status.note ? ' · "' + status.note + '"' : ''}</div>
        </div>
        <button className="btn ghost small" onClick={() => openZtsDocs()}><BookOpen size={15} /> Docs</button>
        <button className="iconbtn" aria-label="Close Studio" onClick={close}><X size={18} /></button>
      </header>
      <nav className="zts-tabs" role="tablist">
        {([['files', FolderOpen, 'Files'], ['templates', Package, 'Templates'], ['memory', Database, 'Memory'], ...(creator ? [['review', ShieldCheck, 'Review']] : [])] as [Tab, typeof X, string][]).map(([k, I, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={'zts-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}><I size={15} /> {l}</button>
        ))}
      </nav>

      {tab === 'files' && (
        <div className="zts-body">
          <aside className="zts-tree" aria-label="Files">
            {FOLDERS.map((fd) => (
              <div key={fd.dir} className="zts-folder">
                <div className="zts-folder-head" title={fd.about}>
                  <FolderOpen size={14} /> <b>{fd.dir}/</b>
                  <button className="iconbtn tiny" aria-label={'New file in ' + fd.dir} onClick={() => newFile(fd.dir)}><FilePlus2 size={14} /></button>
                </div>
                {files.filter((f) => f.path.startsWith(fd.dir + '/')).map((f) => {
                  const d = liveDiff(f.path, f.body)
                  return (
                    <button key={f.path} className={'zts-file' + (cur === f.path ? ' on' : '')} onClick={() => (!dirty || confirm('Drop your unsaved changes?')) && openFile(f.path)}>
                      <FileCode2 size={13} /> {f.path.slice(fd.dir.length + 1)}
                      {d && <span className={'zts-diff ' + d}>{d}</span>}
                    </button>
                  )
                })}
              </div>
            ))}
            <div className="zts-tree-foot">
              <button className="btn small" onClick={submit} disabled={!files.length}><Send size={14} /> Submit for a check</button>
              {status?.status === 'pending' && (
                <button className="btn ghost small" onClick={async () => { try { await openReviewRoom(status.id); close() } catch (e) { toast((e as Error).message, '⚠️') } }}><DoorOpen size={14} /> Review room</button>
              )}
              {mine?.live && <button className="btn ghost small" onClick={async () => { if (confirm('Turn your bot\'s scripts off everywhere? You can submit again later.')) { await studioPull(); dropRoomZts(); load() } }}><Power size={14} /> Turn off</button>}
              <p className="sub tiny">{files.length}/{LIMITS.files} files · {files.filter((f) => f.path.startsWith('commands/')).length}/{LIMITS.commands} commands</p>
            </div>
          </aside>
          <section className="zts-main">
            {problems.length > 0 && (
              <div className="zts-problems" role="alert">
                <b>Fix these, then submit again</b>
                {problems.map((p) => (
                  <div key={p.path}><button className="linkbtn" onClick={() => openFile(p.path)}>{p.path}</button>: {p.errors.join(' · ')}</div>
                ))}
                <button className="linkbtn" onClick={() => setProblems([])}>Hide</button>
              </div>
            )}
            {cur ? (
              <Editor key={cur} path={cur} body={body} setBody={setBody} dirty={dirty} onSave={save} onDelete={del} files={files} bot={bot} />
            ) : (
              <div className="zts-empty">
                <FileCode2 size={40} />
                <h3>Start your bot</h3>
                <p className="sub">Make a command with the <FilePlus2 size={13} /> next to commands/, or grab a ready-made pack from Templates.</p>
                <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
                  <button className="btn" onClick={() => newFile('commands')}>New command</button>
                  <button className="btn ghost" onClick={() => setTab('templates')}>Templates</button>
                  <button className="btn ghost" onClick={() => openZtsDocs('quickstart')}>Quick start</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
      {tab === 'templates' && <Templates files={files} onDone={(path) => load(path)} />}
      {tab === 'memory' && <Memory />}
      {tab === 'review' && creator && <Review />}
    </div>
  )
}

// ---------- the editor with hints, live checks and a test run ----------
function Editor({ path, body, setBody, dirty, onSave, onDelete, files, bot }: {
  path: string; body: string; setBody: (s: string) => void; dirty: boolean; onSave: () => void; onDelete: () => void; files: ZtsFile[]; bot: { name: string; face: string } | null
}) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const [hint, setHint] = useState<{ q: string; at: number } | null>(null)
  const errors = useMemo(() => checkFile(path, body), [path, body])
  const bytes = new TextEncoder().encode(body).length
  const kind = fileKind(path)
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); onSave() }
    if (e.key === 'Tab') {
      e.preventDefault()
      insert('  ')
    }
  }
  const caretHint = () => {
    const t = ta.current
    if (!t) return
    const before = body.slice(0, t.selectionStart)
    const m = /\{([a-z0-9_.+\-=/]*)$/i.exec(before)
    setHint(m ? { q: m[1].toLowerCase(), at: t.selectionStart - m[1].length } : null)
  }
  const insert = (text: string, from?: number) => {
    const t = ta.current
    if (!t) return
    const s = from ?? t.selectionStart
    const e = t.selectionEnd
    const next = body.slice(0, s) + text + body.slice(e)
    setBody(next)
    requestAnimationFrame(() => {
      t.focus()
      t.selectionStart = t.selectionEnd = s + text.length
    })
  }
  const pick = (syntax: string) => {
    if (!hint) return
    const one = syntax.split(' ')[0]
    // replace the "{partial" already typed with the whole block
    insert(one.slice(1), hint.at)
    setHint(null)
  }
  const matches = hint ? BLOCKS.filter((b) => b.name.startsWith(hint.q) || (b.aliases || []).some((a) => a.startsWith(hint.q))).slice(0, 8) : []
  return (
    <div className="zts-editor">
      <div className="zts-ed-head">
        <b className="zts-path">{path}</b>
        {dirty && <span className="zts-dot" title="Not saved">●</span>}
        <span className="grow" />
        <span className={'sub tiny' + (bytes > LIMITS.fileBytes ? ' bad' : '')}>{bytes}/{LIMITS.fileBytes} bytes</span>
        <button className="btn small" onClick={onSave} disabled={!dirty}><Save size={14} /> Save</button>
        <button className="iconbtn" aria-label="Delete file" onClick={onDelete}><Trash2 size={15} /></button>
      </div>
      <div className="zts-ed-wrap">
        <textarea
          ref={ta}
          className="zts-code"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={'Code for ' + path}
          value={body}
          onChange={(e) => { setBody(e.target.value); requestAnimationFrame(caretHint) }}
          onKeyDown={onKey}
          onKeyUp={caretHint}
          onClick={caretHint}
          onBlur={() => setTimeout(() => setHint(null), 150)}
        />
        {matches.length > 0 && (
          <div className="zts-hints" role="listbox" aria-label="Blocks">
            {matches.map((b) => (
              <button key={b.name} role="option" aria-selected={false} className="zts-hint" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(b.syntax)}>
                <code>{b.syntax.split(' ')[0]}</code> <span className="sub tiny">{b.about}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={'zts-check' + (errors.length ? ' bad' : ' ok')} aria-live="polite">
        {errors.length ? errors.slice(0, 4).map((e, i) => <div key={i}>⚠ {e}</div>) : <div>Looks good</div>}
      </div>
      <BlockBar onInsert={(s) => insert(s)} kind={kind} />
      {kind !== 'lib' && <TestRun path={path} files={files.map((f) => (f.path === path ? { ...f, body } : f))} bot={bot} />}
    </div>
  )
}

const QUICK = ['{me}', '{target}', '{args}', '{random:a|b}', '{num:1-10}', '{if(a=b):yes|no}', '{=(x):}', '{math:}', '{save(me.x):}', '{load:me.x}', '{count+:me.x}', '{cooldown:30s}', '{require(mods)}', '{only-me}', '{cardtitle:}', '{icon:trophy}', '{color:pink}', '{theme:neon}', '{field(Name):}', '{button(Tap|green):file}', '{menu(Pick|file):a|b}', '{ask(Question?|Send):file}', '{poll:Q?|A|B}', '{react:🔥}', '{use:look}']
function BlockBar({ onInsert, kind }: { onInsert: (s: string) => void; kind?: string }) {
  return (
    <div className="zts-blockbar" aria-label="Insert a block">
      {kind === 'commands' && <button className="zts-chip" onClick={() => onInsert('---\nabout: \noptions:\n  - who: person, required\n---\n')}>header</button>}
      {QUICK.map((q) => <button key={q} className="zts-chip" onClick={() => onInsert(q)}>{q}</button>)}
    </div>
  )
}

// ---------- test runs happen right in the app with a pretend memory ----------
function TestRun({ path, files, bot }: { path: string; files: ZtsFile[]; bot: { name: string; face: string } | null }) {
  const me = app.get().me
  const [args, setArgs] = useState('')
  const [rank, setRank] = useState(4)
  const [out, setOut] = useState<{ o: ZtsOut; label: string }[]>([])
  const mem = useRef(new Map<string, string>())
  const kind = fileKind(path)
  const people = [
    { id: me?.id || 'me', name: me?.display_name || 'You', handle: me?.handle || 'you' },
    { id: 'test-pal', name: 'Test Pal', handle: 'testpal' },
    { id: 'test-buddy', name: 'Test Buddy', handle: 'testbuddy' }
  ]
  const go = (p: string, extra?: Record<string, string>, label?: string) => {
    const o = run({
      me: people[0], bot: { name: bot?.name || 'Your bot', ownerId: people[0].id }, room: { id: 'test-room', name: 'Test room' }, roomRank: rank,
      files, args: p.startsWith('commands/') ? args : '', people, memory: mem.current, test: true, extra: { message: args, ...extra }
    }, p)
    setOut((x) => [{ o, label: label || (p.startsWith('commands/') ? '/' + p.slice(9, -4) + (args ? ' ' + args : '') : p) }, ...x].slice(0, 6))
  }
  const meta = parseMeta(files.find((f) => f.path === path)?.body || '').meta
  return (
    <div className="zts-test">
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <b className="small">Test</b>
        {kind === 'commands' && <input className="in zts-args" placeholder={meta.options.length ? meta.options.map((o) => o.name).join(' ') + ' (try @testpal)' : 'what they type after the command'} value={args} onChange={(e) => setArgs(e.target.value)} aria-label="Test arguments" />}
        {path === 'events/message.zts' && <input className="in zts-args" placeholder="a chat message" value={args} onChange={(e) => setArgs(e.target.value)} aria-label="Test message" />}
        <select className="in zts-rank" value={rank} onChange={(e) => setRank(+e.target.value)} aria-label="Test as">
          <option value={4}>as room owner</option><option value={3}>as admin</option><option value={2}>as mod</option><option value={1}>as member</option>
        </select>
        <button className="btn small" onClick={() => go(path, kind === 'buttons' ? { data: 'test', picked: 'test', input: args || 'test answer' } : undefined)}><Play size={14} /> Run</button>
        <button className="btn ghost small" title="Forget the pretend memory" onClick={() => { mem.current.clear(); setOut([]) }}><RotateCcw size={14} /> Reset</button>
      </div>
      {out.map(({ o, label }, i) => (
        <div key={out.length - i} className={'zts-preview' + (i ? ' old' : '')}>
          <div className="sub tiny"><ChevronRight size={11} /> {label}{o.only ? ' · only them' : ''}{o.silent ? ' · no card' : ''} · {o.steps} steps</div>
          {o.error ? <div className="zts-check bad">Script error: {o.error}</div> : !o.silent && <PreviewCard o={o} bot={bot} onButton={(file, extra) => go('buttons/' + file + '.zts', extra, 'tapped ' + file)} />}
          {o.dm.length > 0 && <div className="sub tiny">Inbox note: {o.dm[0]}</div>}
          {o.react.length > 0 && <div className="sub tiny">Reactions: {o.react.join(' ')}</div>}
          {o.poll && <div className="sub tiny">Poll: {o.poll.q} ({o.poll.options.join(' / ')})</div>}
        </div>
      ))}
    </div>
  )
}

export function PreviewCard({ o, bot, onButton }: { o: ZtsOut; bot: { name: string; face: string } | null; onButton?: (file: string, extra: Record<string, string>) => void }) {
  const I = ZTS_ICONS[o.card.icon] || ZTS_ICONS.sparkles
  const [ask, setAsk] = useState('')
  return (
    <div className={'gcard' + (o.only ? ' only' : '') + (o.card.theme ? ' zts-t-' + o.card.theme : '')} style={o.card.color ? ({ '--zc': o.card.color } as React.CSSProperties) : undefined}>
      <div className="gcard-head"><BotAvatar face={bot?.face || 'bot'} size={26} /><b className="gcard-botname">{bot?.name || 'Your bot'}</b><span className="bot-tag">BOT</span>{o.only && <span className="gcard-tag">only them</span>}</div>
      {(o.card.title || o.card.icon) && <div className="gcard-top"><span className="gcard-ico"><I size={16} /></span><b>{o.card.title}</b></div>}
      {o.card.text && <div className="gcard-text">{o.card.text}</div>}
      {o.card.fields.length > 0 && <div className="zts-fields">{o.card.fields.map((f, i) => <div key={i} className="zts-field"><span className="zts-fname">{f.name}</span><span className="zts-fval">{f.value}</span></div>)}</div>}
      {o.card.footer && <div className="zts-footer">{o.card.footer}</div>}
      {(o.buttons.length > 0 || o.menu) && (
        <div className="zts-actions">
          {o.buttons.map((b, i) => <button key={i} className={'zts-btn ' + b.style} disabled={!onButton} onClick={() => onButton?.(b.file, { data: b.data })}>{b.label}</button>)}
          {o.menu && (
            <select className="zts-menu" value="" disabled={!onButton} aria-label={o.menu.placeholder} onChange={(e) => e.target.value && onButton?.(o.menu!.file, { picked: e.target.value })}>
              <option value="">{o.menu.placeholder}</option>
              {o.menu.options.map((x) => <option key={x}>{x}</option>)}
            </select>
          )}
        </div>
      )}
      {o.ask && (
        <form className="zts-form" onSubmit={(e) => { e.preventDefault(); if (ask.trim()) onButton?.(o.ask!.file, { input: ask.trim() }) }}>
          <label className="small">{o.ask.question}</label>
          <div className="row" style={{ gap: 6 }}><input className="in" value={ask} onChange={(e) => setAsk(e.target.value)} aria-label={o.ask.question} /><button className="zts-btn purple" disabled={!onButton}>{o.ask.label}</button></div>
        </form>
      )}
    </div>
  )
}

// ---------- templates ----------
function Templates({ files, onDone }: { files: ZtsFile[]; onDone: (path: string) => void }) {
  const [peek, setPeek] = useState<string | null>(null)
  const add = async (t: Template, overwrite = false) => {
    const clash = t.files.filter((f) => files.some((x) => x.path === f.path))
    if (clash.length && !overwrite) {
      if (confirm(`You already have ${clash.map((f) => f.path).join(', ')}. Replace ${clash.length === 1 ? 'it' : 'them'}? (Cancel keeps yours and adds the rest)`)) return add(t, true)
    }
    try {
      const r = await studioImport(t.files, overwrite)
      toast(`${t.name}: ${r.added} file${r.added === 1 ? '' : 's'} added`, '📦')
      onDone(t.files[0].path)
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  return (
    <div className="zts-pad">
      <p className="sub">Templates copy files into your drafts. Change anything you like, test it, then submit. Look packs add <code>lib/look.zts</code>: put <code>{'{use:look}'}</code> in a script to use that style. Same as <code>/zts import name</code> in chat.</p>
      {(['script', 'look'] as const).map((k) => (
        <div key={k}>
          <h4 className="zts-h">{k === 'script' ? 'Script packs' : 'Look packs (card styles)'}</h4>
          <div className="zts-tpl-grid">
            {TEMPLATES.filter((t) => t.kind === k).map((t) => {
              const I = ZTS_ICONS[t.icon] || ZTS_ICONS.package
              return (
                <div key={t.id} className={'zts-tpl' + (k === 'look' ? ' zts-t-' + t.id.slice(5) : '')}>
                  <div className="row" style={{ gap: 8 }}><span className="gcard-ico"><I size={16} /></span><b>{t.name}</b></div>
                  <p className="small">{t.about}</p>
                  <div className="zts-teach">{t.teaches.map((x) => <code key={x}>{x}</code>)}</div>
                  <div className="row" style={{ gap: 6 }}>
                    <button className="btn small" onClick={() => add(t)}>Add to my bot</button>
                    <button className="btn ghost small" onClick={() => setPeek(peek === t.id ? null : t.id)}>{peek === t.id ? 'Hide' : 'Peek'} files</button>
                  </div>
                  <div className="sub tiny">/zts import {t.id.replace('look-', 'look:')}</div>
                  {peek === t.id && t.files.map((f) => <div key={f.path}><b className="tiny">{f.path}</b><pre className="zts-pre">{f.body}</pre></div>)}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------- memory ----------
function Memory() {
  const [rows, setRows] = useState<{ k: string; v: string; at: string }[] | null>(null)
  const load = () => studioMemory().then(setRows, (e) => toast(e.message, '⚠️'))
  useEffect(() => { load() }, [])
  const show = (k: string) => k.replace(/^b:/, '').replace(/^u:[^:]+:/, 'person.').replace(/^r:[^:]+:/, 'room.').replace(/^c:uses:/, 'uses of /')
  return (
    <div className="zts-pad">
      <p className="sub">What your live bot remembers ({'{save}'}, {'{count+}'}, {'{push}'}). Test runs in the Studio use pretend memory, not this.</p>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn ghost small" onClick={load}><RotateCcw size={14} /> Refresh</button>
        <button className="btn ghost small" disabled={!rows?.length} onClick={async () => { if (confirm('Wipe everything your bot remembers? Coins, counters, notes… all gone. This can\'t be undone.')) { await studioWipe(); load() } }}><Trash2 size={14} /> Wipe all</button>
      </div>
      {rows && !rows.length && <p className="sub">Nothing yet.</p>}
      <div className="zts-mem">
        {rows?.map((r) => (
          <div key={r.k} className="zts-mem-row">
            <code>{show(r.k)}</code>
            <span className="grow">{r.v}</span>
            <button className="iconbtn tiny" aria-label={'Forget ' + show(r.k)} onClick={async () => { await studioWipe(r.k); load() }}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------- creators check versions ----------
function Review() {
  const [q, setQ] = useState<ReleaseReview[] | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const load = () => releaseQueue().then(setQ, (e) => toast(e.message, '⚠️'))
  useEffect(() => { load() }, [])
  const decide = async (r: ReleaseReview, ok: boolean) => {
    const note = ok ? prompt('Note for them (optional)', '') : prompt('What should they change?', '')
    if (!ok && note === null) return
    try {
      await releaseReview(r.id, ok, note || undefined)
      toast(ok ? 'Live!' : 'Sent back', ok ? '✅' : '↩️')
      load()
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  return (
    <div className="zts-pad">
      <p className="sub">Bot scripts waiting for a check. Read every file: kid-safe words, no bullying, no spam loops, nothing that asks for personal info.</p>
      {q && !q.length && <p className="sub">All caught up.</p>}
      {q?.map((r) => {
        return (
          <div key={r.id} className="zts-rev">
            <div className="row" style={{ gap: 8 }}>
              <b className="grow">{r.bot} <span className="sub small">by {r.by} (@{r.handle})</span></b>
              <button className="btn ghost small" onClick={() => openReviewRoom(r.id).then(() => window.dispatchEvent(new CustomEvent('zeet:zts-studio-close')), (e) => toast(e.message, '⚠️'))}><DoorOpen size={14} /> {r.room ? 'Join sandbox room' : 'Open sandbox room'}</button>
              <button className="btn small" onClick={() => decide(r, true)}>Approve</button>
              <button className="btn ghost small" onClick={() => decide(r, false)}>Needs changes</button>
            </div>
            <div className="sub small">
              {r.manifest.commands.map((c) => '/' + c.name).join(' ') || 'no commands'}
              {r.manifest.join ? ' · welcome event' : ''}{r.manifest.triggers ? ' · triggers: ' + r.manifest.triggers.words.join(', ') : ''}
            </div>
            <button className="linkbtn" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Hide' : 'Read'} {r.files.length} files</button>
            {open === r.id && <CodeFiles files={r.files} live={r.live} />}
          </div>
        )
      })}
    </div>
  )
}

/** a version's files, read-only, each with a Copy button (Review tab and a review room's Code tab) */
export function CodeFiles({ files, live }: { files: ZtsFile[]; live?: ZtsFile[] | null }) {
  const old = new Map((live || []).map((f) => [f.path, f.body]))
  const tag = (f: ZtsFile) => (!live ? '' : !old.has(f.path) ? 'new' : old.get(f.path) !== f.body ? 'changed' : 'same')
  const all = files.map((f) => '// ' + f.path + '\n' + f.body.trim()).join('\n\n')
  return (
    <div className="zts-codefiles">
      <div className="row" style={{ gap: 6 }}>
        <span className="sub small grow">{files.length} file{files.length === 1 ? '' : 's'}{live ? ' · compared with the live version' : ''}</span>
        <button className="btn ghost small" onClick={() => copyText(all, 'Copied every file')}><Copy size={13} /> Copy all</button>
      </div>
      {files.map((f) => (
        <div key={f.path} className="zts-codefile">
          <div className="row" style={{ gap: 6 }}>
            <b className="tiny grow">{f.path} {tag(f) && <span className={'zts-diff ' + (tag(f) === 'same' ? '' : tag(f))}>{tag(f)}</span>}</b>
            <button className="iconbtn tiny" aria-label={'Copy ' + f.path} title="Copy" onClick={() => copyText(f.body, 'Copied ' + f.path)}><Copy size={13} /></button>
          </div>
          <pre className="zts-pre">{f.body}</pre>
        </div>
      ))}
    </div>
  )
}
