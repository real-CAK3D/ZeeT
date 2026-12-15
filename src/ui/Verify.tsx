// Prove a social or gamer tag is really yours (migration 126, edge function zt-verify).
import { useEffect, useState } from 'react'
import { BadgeCheck, Copy, Download, ShieldCheck, UsersRound } from 'lucide-react'
import { sb } from '../lib/supabase'
import { app, copyText, refreshMe, toast } from '../lib/app'
import { SOCIALS, TAG_PLATFORMS, iconUrl } from '../lib/levels'
import { connectDiscord } from '../lib/nowplaying'
import { Sheet } from './kit'

export type Method = 'discord' | 'login' | 'code' | 'skin' | 'staff' | 'gang'
type Way = 'discord' | 'code' | 'skin' | 'staff' | 'login' | 'gang'
const WAY: Record<string, Way> = {
  tiktok: 'discord', youtube: 'discord', twitch: 'discord', x: 'discord', spotify: 'discord', github: 'discord', bluesky: 'discord', website: 'discord',
  psn: 'discord', xbox: 'discord', steam: 'discord', epic: 'discord', roblox: 'discord', discord: 'discord',
  chesscom: 'code', minecraft: 'skin', battlenet: 'login',
  instagram: 'staff', snapchat: 'staff', threads: 'staff', soundcloud: 'staff', pinterest: 'staff',
  switch: 'gang', riot: 'gang', activision: 'gang', ea: 'gang', ubisoft: 'gang'
}
export const isProven = (m?: string) => !!m && m !== 'gang'
export const canVouch = (platform: string) => WAY[platform] === 'gang' || platform === 'battlenet'
const info = (id: string) => [...SOCIALS, ...TAG_PLATFORMS].find((x) => x.id === id)
const WHERE: Record<string, string> = {
  instagram: 'your bio', threads: 'your bio', soundcloud: 'your bio', pinterest: 'your "About"',
  snapchat: 'your display name (Settings → Name)'
}

export function Mark({ method, size = 15 }: { method?: string; size?: number }) {
  if (!method) return null
  const gang = method === 'gang'
  const label = gang ? 'Confirmed by their gang' : "Verified: it's really theirs"
  const I = gang ? UsersRound : BadgeCheck
  return <span className={'vmark' + (gang ? ' gang' : '')} role="img" aria-label={label} title={label}><I size={size} /></span>
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.functions.invoke('zt-verify', { body })
  if (error) {
    let msg = "We're cooked. Try again?"
    try { msg = (await (error as any).context.json()).error || msg } catch {}
    throw new Error(msg)
  }
  return data as T
}

/** Verify button for one row in the editors */
export function VerifyButton({ platform, name }: { platform: string; name: string }) {
  const me = app.use((s) => s.me)!
  const [open, setOpen] = useState(false)
  const m = me.verified?.[platform]
  if (isProven(m)) return (
    <button className="btn sm ghost" title="Remove the verified mark so you can change the name" onClick={async () => {
      const { error } = await sb.rpc('zt_link_drop', { p_platform: platform })
      if (error) return toast(error.message, '⚠️')
      await refreshMe(); toast('Unverified. You can edit it now.', '🔗')
    }}><Mark method={m} /> Unlock</button>
  )
  return <>
    <button className="btn sm" onClick={() => setOpen(true)}>{m ? <Mark method={m} /> : <BadgeCheck size={14} />} {m ? 'Confirmed' : 'Verify'}</button>
    {open && <VerifySheet platform={platform} name={name} onClose={() => setOpen(false)} />}
  </>
}

function VerifySheet({ platform, name, onClose }: { platform: string; name: string; onClose: () => void }) {
  const p = info(platform)!
  const way = WAY[platform]
  const [who, setWho] = useState(name.trim().replace(/^@/, ''))
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [bnet, setBnet] = useState<boolean | null>(null)
  useEffect(() => { if (way === 'login') call<{ battlenet: boolean }>({ do: 'ways' }).then((r) => setBnet(r.battlenet)).catch(() => setBnet(false)) }, [way])
  useEffect(() => {
    // pick up where they left off
    if (!['code', 'skin', 'staff'].includes(way)) return
    sb.from('zt_link_checks').select('name, code, state').eq('platform', platform).maybeSingle().then(({ data }) => {
      if (data) { setWho(data.name); setCode(data.code); setSent(data.state === 'waiting') }
    })
  }, [platform, way])
  const run = (f: () => Promise<void>) => async () => {
    setBusy(true)
    try { await f() } catch (e) { toast((e as Error).message, '⚠️') } finally { setBusy(false) }
  }
  const start = run(async () => {
    const { data, error } = await sb.rpc('zt_link_start', { p_platform: platform, p_name: who })
    if (error) throw error
    setCode(data as string); setSent(false)
  })
  const check = run(async () => {
    await call({ do: 'check', platform })
    await refreshMe(); toast(`${p.name} verified. That's you fr.`, '✅'); onClose()
  })
  const ready = run(async () => {
    const { error } = await sb.rpc('zt_link_ready', { p_platform: platform })
    if (error) throw error
    setSent(true); toast('Sent to staff', '✅')
  })
  const codeBox = <button className="btn" style={{ fontFamily: 'monospace', fontSize: 18 }} onClick={() => copyText(code, 'Code copied')}><Copy size={15} /> {code}</button>
  return (
    <Sheet open portal onClose={onClose} title={`Verify ${p.name}`}>
      <div className="col" style={{ gap: 12 }}>
        {way === 'discord' && <>
          <p className="small" style={{ margin: 0 }}>Link your {p.name} in Discord first (<b>User Settings → Connections</b>), then sign in with Discord here. Discord tells us which accounts are yours and you pick which ones go on your profile.</p>
          <button className="btn primary" onClick={() => connectDiscord(true)}><BadgeCheck size={16} /> Verify with Discord</button>
        </>}
        {way === 'login' && (bnet === null ? <div className="sub">Cooking…</div> : bnet
          ? <button className="btn primary" disabled={busy} onClick={run(async () => {
              const state = crypto.randomUUID()
              sessionStorage.setItem('zeet:bnet', state)
              location.href = (await call<{ url: string }>({ do: 'battlenet', state })).url
            })}>Sign in with Battle.net</button>
          : <GangHow />)}
        {way === 'gang' && <GangHow />}
        {['code', 'skin', 'staff'].includes(way) && <>
          <label className="small sub" htmlFor="vname">Your {p.name} username</label>
          <div className="row">
            <input id="vname" className="in grow" value={who} maxLength={40} autoCapitalize="none" spellCheck={false} onChange={(e) => { setWho(e.target.value); setCode('') }} />
            {!code && <button className="btn primary" disabled={busy || !who.trim()} onClick={start}>Get my code</button>}
          </div>
        </>}
        {code && way === 'code' && <>
          {codeBox}
          <ol className="small" style={{ margin: 0, paddingLeft: 20 }}><li>On Chess.com go to <b>Settings → Profile</b>.</li><li>Put the code in the <b>Location</b> box and save.</li><li>Come back and tap Check. You can take it out after.</li></ol>
          <button className="btn primary" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check it'}</button>
          <div className="tiny sub">Chess.com can be slow to update. If it isn't there yet, try again later. Your code lasts 7 days.</div>
        </>}
        {code && way === 'skin' && <>
          <ol className="small" style={{ margin: 0, paddingLeft: 20 }}><li>Save your ZeeT skin. The shirt is different for everyone.</li><li>In the Minecraft Launcher: <b>Skins → New skin</b>, pick the file, then <b>Save & Use</b>.</li><li>Come back and tap Check. Then put your old skin back.</li></ol>
          <button className="btn" onClick={() => saveSkin(code)}><Download size={15} /> Save my ZeeT skin</button>
          <button className="btn primary" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check it'}</button>
          <div className="tiny sub">For Java Edition. On Bedrock you use your Xbox name, so verify Xbox instead.</div>
        </>}
        {code && way === 'staff' && <>
          {codeBox}
          <ol className="small" style={{ margin: 0, paddingLeft: 20 }}><li>Put the code in {WHERE[platform]} on {p.name}.</li><li>Tap the button below. A ZeeT staff member opens your page and looks for it.</li><li>Leave it there until you get the news in your inbox.</li></ol>
          {sent ? <div className="card small"><ShieldCheck size={15} /> Waiting on staff. Keep the code up for now.</div> : <button className="btn primary" disabled={busy} onClick={ready}>It's on there</button>}
        </>}
        <div className="tiny sub">ZeeT never sees your password for any of these.</div>
      </div>
    </Sheet>
  )
}
const GangHow = () => <p className="small" style={{ margin: 0 }}>They don't give apps a way to check who owns a name. So your gang does it: when <b>2 people in your gang</b> who play with you open your profile and tap <b>That's them</b>, you get the gang mark. Change the name and it starts over.</p>

// ---------- the Minecraft skin: shirt colours come from the code (same maths in zt-verify) ----------
const PALETTE = ['#ffffff', '#ffd166', '#ff5fb0', '#2ee6c5']
export async function skinCanvas(code: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h) }
  r('#2a1248', 0, 0, 32, 16); r('#3a1a66', 0, 16, 56, 16); r('#3a1a66', 16, 48, 32, 16)
  r('#0b0714', 9, 10, 6, 4); r('#2ee6c5', 10, 11, 1, 2); r('#2ee6c5', 13, 11, 1, 2)
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)))
  for (let i = 0; i < 16; i++) r(PALETTE[(h[i >> 2] >> ((i % 4) * 2)) & 3], 20 + (i % 8), 24 + (i >> 3), 1, 1)
  return c
}
async function saveSkin(code: string) {
  const a = document.createElement('a')
  a.href = (await skinCanvas(code)).toDataURL('image/png')
  a.download = 'zeet-skin.png'
  a.click()
}

// ---------- back from Discord: pick which ones go on the profile ----------
let token = ''
export function offerLinks(t: string) { token = t; window.dispatchEvent(new CustomEvent('zeet:links')) }
export function VerifyHost() {
  const [open, setOpen] = useState(!!token)
  useEffect(() => {
    const f = () => setOpen(true)
    window.addEventListener('zeet:links', f)
    return () => window.removeEventListener('zeet:links', f)
  }, [])
  return open ? <PickLinks onClose={() => { token = ''; setOpen(false) }} /> : null
}
function PickLinks({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<{ platform: string; name: string }[] | null>(null)
  const [picks, setPicks] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { call<{ links: { platform: string; name: string }[] }>({ do: 'discord', token }).then((r) => setList(r.links)).catch((e) => setErr(e.message)) }, [])
  const save = async () => {
    setBusy(true)
    try {
      const r = await call<{ done: string[] }>({ do: 'discord', token, picks })
      await refreshMe(); toast(`${r.done.length} verified. W.`, '✅'); onClose()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet open portal onClose={onClose} title="Pick what goes on your profile">
      <div className="col" style={{ gap: 8 }}>
        {err && <div className="card small">{err}</div>}
        {!list && !err && <div className="sub">Cooking…</div>}
        {list && <div className="small sub">Discord says these are yours. Nothing is added unless you tick it, and we don't save the rest.</div>}
        {list?.map((l) => {
          const p = info(l.platform)!
          return (
            <label key={l.platform} className="card tap row" style={{ padding: '8px 12px' }}>
              <input type="checkbox" checked={picks.includes(l.platform)} onChange={(e) => setPicks(e.target.checked ? [...picks, l.platform] : picks.filter((x) => x !== l.platform))} />
              <span className="tagicon" style={{ background: p.color }}>{p.slug ? <img src={iconUrl(p.slug)} alt="" width={16} height={16} /> : null}</span>
              <span className="grow ellipsis"><b>{l.name}</b> <span className="tiny sub">{p.name}</span></span>
            </label>
          )
        })}
        {list && <button className="btn primary" disabled={busy || !picks.length} onClick={save}>{busy ? 'Saving…' : `Add ${picks.length || ''} to my profile`}</button>}
        {list && list.length < 3 && <div className="tiny sub">Missing one? Link it in Discord under User Settings → Connections, then verify again.</div>}
      </div>
    </Sheet>
  )
}

/** back from Battle.net (/link/battlenet): finish after boot */
export function takeBnetReturn(): string | null {
  if (location.pathname !== '/link/battlenet') return null
  const q = new URLSearchParams(location.search), want = sessionStorage.getItem('zeet:bnet')
  sessionStorage.removeItem('zeet:bnet')
  history.replaceState(null, '', '/')
  return want && q.get('state') === want ? q.get('code') : null
}
export async function finishBnet(code: string | null) {
  if (!code || !app.get().me) return
  try { await call({ do: 'battlenet', code }); await refreshMe(); toast('Battle.net verified', '✅') } catch (e) { toast((e as Error).message, '⚠️') }
}

/** on someone's card: "yep, that's their name" */
export function VouchButton({ user, platform }: { user: string; platform: string }) {
  const [n, setN] = useState<number | null>(null)
  if (n !== null) return <span className="tiny">{n >= 2 ? 'Confirmed' : `${n} of 2`}</span>
  return <button className="btn sm" title="Only tap this if you know it's really them" onClick={async () => {
    const { data, error } = await sb.rpc('zt_link_vouch', { p_user: user, p_platform: platform })
    if (error) return toast(error.message, '⚠️')
    setN(data as number); toast(data as number >= 2 ? 'Confirmed. They got the gang mark.' : 'Counted. One more from the gang to go.', '✅')
  }}>That's them</button>
}
