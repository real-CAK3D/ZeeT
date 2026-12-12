// ZeeTScript docs viewer: page list, search, examples you can try, and the full block reference.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBack } from '../lib/back'
import { X, Search, Play, Copy, ChevronLeft, ChevronRight, Menu, FileCode2 } from 'lucide-react'
import { DOCS, DOC_GROUPS, type DocPage } from '../lib/zts/docs'
import { BLOCKS, run, type ZtsOut } from '../lib/zts/engine'
import { openStudio } from '../lib/zts/slash'
import { app, toast, copyText } from '../lib/app'
import { PreviewCard } from './ZtsStudio'

function findPage(q?: string): DocPage {
  if (!q) return DOCS[0]
  const s = q.toLowerCase().trim()
  return DOCS.find((d) => d.id === s) || DOCS.find((d) => d.title.toLowerCase().includes(s)) || DOCS.find((d) => (d.keywords || '').includes(s)) || DOCS[0]
}

export function ZtsDocs() {
  const [open, setOpen] = useState(false)
  useBack(open, () => setOpen(false))
  const [page, setPage] = useState<DocPage>(DOCS[0])
  const [q, setQ] = useState('')
  const [nav, setNav] = useState(false)
  const main = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const o = (e: Event) => {
      setPage(findPage((e as CustomEvent).detail?.page))
      setQ('')
      setOpen(true)
    }
    window.addEventListener('zeet:zts-docs', o)
    return () => window.removeEventListener('zeet:zts-docs', o)
  }, [])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])
  const go = (p: DocPage) => {
    setPage(p)
    setNav(false)
    main.current?.scrollTo({ top: 0 })
  }
  const hits = useMemo(() => {
    const s = q.toLowerCase().trim()
    if (!s) return null
    const pages = DOCS.filter((d) => (d.title + ' ' + d.body + ' ' + (d.keywords || '')).toLowerCase().includes(s))
    const blocks = BLOCKS.filter((b) => (b.name + ' ' + b.syntax + ' ' + b.about + ' ' + (b.aliases || []).join(' ')).toLowerCase().includes(s))
    return { pages, blocks }
  }, [q])
  if (!open) return null
  const i = DOCS.indexOf(page)
  return (
    <div className="zts-screen zts-docs" role="dialog" aria-label="ZeeTScript docs">
      <header className="zts-top">
        <button className="iconbtn zts-navbtn" aria-label="Pages" onClick={() => setNav(!nav)}><Menu size={18} /></button>
        <FileCode2 size={20} />
        <div className="grow"><b>ZeeTScript docs</b><div className="sub small">ZTS 1.0 · build your bot's own commands</div></div>
        <button className="btn ghost small" onClick={() => { setOpen(false); openStudio() }}>Open Studio</button>
        <button className="iconbtn" aria-label="Close docs" onClick={() => setOpen(false)}><X size={18} /></button>
      </header>
      <div className="zts-body">
        <aside className={'zts-docnav' + (nav ? ' show' : '')} aria-label="Pages">
          <label className="zts-search">
            <Search size={14} />
            <input placeholder="Search the docs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the docs" />
          </label>
          {DOC_GROUPS.map((g) => (
            <div key={g}>
              <div className="zts-docgroup">{g}</div>
              {DOCS.filter((d) => d.group === g).map((d) => (
                <button key={d.id} className={'zts-doclink' + (d === page && !hits ? ' on' : '')} onClick={() => { setQ(''); go(d) }}>{d.title}</button>
              ))}
            </div>
          ))}
        </aside>
        <main className="zts-docmain" ref={main}>
          {hits ? (
            <div>
              <h2>Results for "{q}"</h2>
              {!hits.pages.length && !hits.blocks.length && <p className="sub">Nothing found. Try another word, like "button" or "coins".</p>}
              {hits.blocks.length > 0 && <BlockTable list={hits.blocks} />}
              {hits.pages.map((d) => (
                <button key={d.id} className="zts-hit" onClick={() => { setQ(''); go(d) }}>
                  <b>{d.title}</b> <span className="sub small">{d.group}</span>
                  <span className="sub small">{snippet(d.body, q)}</span>
                </button>
              ))}
            </div>
          ) : (
            <article>
              <div className="sub small">{page.group}</div>
              <h2>{page.title}</h2>
              <Doc body={page.body} />
              <div className="zts-pager">
                {i > 0 ? <button className="btn ghost small" onClick={() => go(DOCS[i - 1])}><ChevronLeft size={14} /> {DOCS[i - 1].title}</button> : <span />}
                {i < DOCS.length - 1 && <button className="btn ghost small" onClick={() => go(DOCS[i + 1])}>{DOCS[i + 1].title} <ChevronRight size={14} /></button>}
              </div>
            </article>
          )}
        </main>
      </div>
    </div>
  )
}

function snippet(body: string, q: string) {
  const s = body.toLowerCase().indexOf(q.toLowerCase())
  if (s < 0) return ''
  return '…' + body.slice(Math.max(0, s - 40), s + 70).replace(/[`#*>|\n]+/g, ' ') + '…'
}

/** `code` and **bold** inside a line */
function inline(t: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g
  let last = 0
  let k = 0
  for (const m of t.matchAll(re)) {
    if (m.index! > last) out.push(t.slice(last, m.index))
    out.push(m[1] !== undefined ? <code key={k++}>{m[1]}</code> : <b key={k++}>{m[2]}</b>)
    last = m.index! + m[0].length
  }
  if (last < t.length) out.push(t.slice(last))
  return out
}

function Doc({ body }: { body: string }) {
  const lines = body.replace(/^\n/, '').split('\n')
  const out: ReactNode[] = []
  let k = 0
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (l.startsWith('```')) {
      const lang = l.slice(3).trim()
      const code: string[] = []
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i])
      out.push(<Example key={k++} code={code.join('\n')} tryable={lang === 'zts'} />)
    } else if (l.trim() === '{{BLOCKS}}') out.push(<BlockTable key={k++} list={BLOCKS} />)
    else if (l.startsWith('## ')) out.push(<h3 key={k++}>{l.slice(3)}</h3>)
    else if (l.startsWith('> ')) out.push(<div key={k++} className="zts-tip">{inline(l.slice(2))}</div>)
    else if (l.startsWith('- ')) {
      const items = [l]
      while (lines[i + 1]?.startsWith('- ')) items.push(lines[++i])
      out.push(<ul key={k++}>{items.map((x, j) => <li key={j}>{inline(x.slice(2))}</li>)}</ul>)
    } else if (/^\d+\. /.test(l)) {
      const items = [l]
      while (/^\d+\. /.test(lines[i + 1] || '')) items.push(lines[++i])
      out.push(<ol key={k++}>{items.map((x, j) => <li key={j}>{inline(x.replace(/^\d+\. /, ''))}</li>)}</ol>)
    } else if (l.startsWith('| ')) {
      const rows = [l]
      while (lines[i + 1]?.startsWith('| ')) rows.push(lines[++i])
      // cells split on " | " so a | inside {random:a|b} stays in its cell
      const cells = (r: string) => r.replace(/^\|\s*/, '').replace(/\s*\|\s*$/, '').split(' | ')
      const [head, ...rest] = rows
      out.push(
        <div key={k++} className="zts-table-wrap">
          <table className="zts-table">
            <thead><tr>{cells(head).map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
            <tbody>{rest.map((r, j) => <tr key={j}>{cells(r).map((c, n) => <td key={n}>{n === 0 && /^\{/.test(c) ? <code>{c}</code> : inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )
    } else if (l.trim()) out.push(<p key={k++}>{inline(l)}</p>)
  }
  return <div className="zts-doc">{out}</div>
}

function Example({ code, tryable }: { code: string; tryable: boolean }) {
  const [o, setO] = useState<ZtsOut | null>(null)
  const mem = useRef(new Map<string, string>())
  const me = app.get().me
  const tryIt = () => {
    const people = [{ id: me?.id || 'me', name: me?.display_name || 'You', handle: me?.handle || 'you' }, { id: 'pal', name: 'Maya', handle: 'maya' }, { id: 'pal2', name: 'Leo', handle: 'leo' }]
    setO(run({ me: people[0], bot: { name: 'Your bot', ownerId: people[0].id }, room: { id: 'docs', name: 'The Den' }, roomRank: 4, files: [{ path: 'commands/example.zts', body: code }], args: '@maya hello there', people, memory: mem.current, test: true }, 'commands/example.zts'))
  }
  return (
    <div className="zts-example">
      <pre className="zts-pre">{code}</pre>
      <div className="row" style={{ gap: 6 }}>
        {tryable && <button className="btn small" onClick={tryIt}><Play size={13} /> {o ? 'Run again' : 'Try it'}</button>}
        <button className="btn ghost small" onClick={() => copyText(code)}><Copy size={13} /> Copy</button>
      </div>
      {o && (o.error ? <div className="zts-check bad">Script error: {o.error}</div> : o.silent ? <div className="sub small">(no card: the script ran silently)</div> : <PreviewCard o={o} bot={{ name: 'Your bot', face: 'bot' }} />)}
      {o && tryable && /\{(args|1|2\+?|target|who)\b/.test(code) && <div className="sub tiny">Pretend they typed: @maya hello there</div>}
    </div>
  )
}

function BlockTable({ list }: { list: typeof BLOCKS }) {
  const groups = [...new Set(list.map((b) => b.group))]
  return (
    <div>
      {groups.map((g) => (
        <div key={g}>
          <h3>{g}</h3>
          <div className="zts-table-wrap">
            <table className="zts-table">
              <tbody>
                {list.filter((b) => b.group === g).map((b) => (
                  <tr key={b.name}>
                    <td><code>{b.syntax}</code>{b.aliases?.length ? <div className="sub tiny">also {b.aliases.map((a) => '{' + a + '}').join(' ')}</div> : null}</td>
                    <td>{b.about}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  )
}
