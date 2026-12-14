import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { BotKeyCard, OilCard } from '../ui/BotKey'
import { AnimatePresence, motion } from 'motion/react'
import { sb } from '../lib/supabase'
import { app, toast, refreshMe } from '../lib/app'
import { shopLive, SHOP, SLOTS, TIERS, fmtPts, shortPts, item, itemCur, itemCost, payOptions, canPay, shortBy, type Flair, type PayOpt, type Part, type ShopItem, type Slot } from '../lib/shop'
import { CUR, fmtZc } from '../lib/wallet'
import { WalletBar, CurIco } from '../ui/Wallet'
import { Avatar, Name, TitleTag, confetti, PointsCounter } from '../ui/kit'
import { CardFx, ProfileFx } from '../ui/ProfileCard'
import { sfx } from '../lib/sounds'
import { BadgeMarket } from '../ui/Badges'
// the stock market (and its chart) downloads when someone first opens Stonks
const Exchange = lazy(() => import('../ui/Exchange').then((m) => ({ default: m.Exchange })))
import { HeaderFx } from '../fx/HeaderFx'
import HoloFlip, { type HoloPreset } from '../fx/HoloFlip'
import { ScratchShop } from '../ui/ScratchCards'
import { Ico } from '../ui/icons'
import { SectionTabs } from '../ui/SectionTabs'

export async function loadOwned(uid: string) {
  const { data } = await sb.from('zt_owned').select('item_id').eq('user_id', uid)
  return new Set((data || []).map((r) => r.item_id as string))
}

export function entranceBurst(glyph: string) {
  const el = document.createElement('div')
  el.className = 'entrance-burst'
  el.textContent = glyph
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 1700)
  confetti({ count: 120, emoji: glyph })
}

const SLOT_GROUPS: { id: string; label: string; ids: string[] }[] = [
  { id: 'pfp', label: '⭕ Avatar', ids: ['frame', 'avatar_deco', 'avatar_fx'] },
  { id: 'name', label: '✨ Name & title', ids: ['name_color', 'name_fx', 'title'] },
  { id: 'card', label: '🪪 Profile card', ids: ['card_fx', 'header_fx', 'holo_fx', 'profile_fx'] },
  { id: 'rooms', label: '🚪 In rooms', ids: ['entrance', 'bubble'] }
]

export default function Shop() {
  const me = app.use((s) => s.me)!
  const [mode, setMode] = useState<'flair' | 'badges' | 'scratch' | 'stocks'>(() => {
    const m = sessionStorage.getItem('zeet:shop-mode')
    return m === 'badges' || m === 'scratch' || m === 'stocks' ? m : 'flair'
  })
  useEffect(() => sessionStorage.removeItem('zeet:shop-mode'), [])
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="seg" data-help="shop-mode">
        <button className={mode === 'flair' ? 'on' : ''} onClick={() => setMode('flair')}><Ico e="🛍" /> Drip</button>
        <button className={mode === 'badges' ? 'on' : ''} onClick={() => setMode('badges')}><Ico e="🏅" /> Drip market</button>
        <button className={mode === 'scratch' ? 'on' : ''} onClick={() => setMode('scratch')}><Ico e="🎟" /> Scratch-offs</button>
        <button className={mode === 'stocks' ? 'on' : ''} onClick={() => setMode('stocks')}><Ico e="📈" /> Stonks</button>
      </div>
      {mode === 'stocks' ? (
        <>
          <div className="row between">
            <h1 style={{ margin: 0 }}>Stonks</h1>
            <WalletBar only={['zc', 'aura']} swap />
          </div>
          <Suspense fallback={<div className="card sub">Loading the ZSX…</div>}>
            <Exchange />
          </Suspense>
        </>
      ) : mode === 'flair' ? (
        <FlairShop />
      ) : mode === 'scratch' ? (
        <ScratchShop />
      ) : (
        <>
          <div className="row between">
            <h1 style={{ margin: 0 }}>Drip market</h1>
            <b className="points" style={{ fontSize: '1.3em' }}><Ico e="✨" /> <PointsCounter value={me.points} /></b>
          </div>
          <BadgeMarket />
        </>
      )}
    </div>
  )
}

function FlairShop() {
  const me = app.use((s) => s.me)!
  const [owned, setOwned] = useState<Set<string>>(new Set())
  const [slot, setSlot] = useState<Slot>('frame')
  const [sel, setSel] = useState<ShopItem | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadOwned(me.id).then(setOwned)
    refreshMe()
  }, [me.id])

  const flair: Flair = me.flair || {}
  const preview: Flair = sel ? { ...flair, [sel.slot]: sel.id } : flair
  const off = shopLive.use((x) => x.off)
  const items = SHOP.filter((i) => i.slot === slot && (!off.has(i.id) || owned.has(i.id))).sort((a, b) => a.price - b.price)
  const next = useMemo(() => SHOP.filter((i) => !off.has(i.id) && !owned.has(i.id) && itemCur(i) === 'aura' && i.price > me.points).sort((a, b) => a.price - b.price)[0], [owned, me.points, off])
  const ownedCount = owned.size

  const buy = async (it: ShopItem, o: PayOpt) => {
    const say = o.parts.map((p) => `${fmtAmt(p)} ${CUR[p.c].name}`).join(' + ')
    if (!confirm(`Buy ${it.name} for ${say}? It can't be refunded.`)) return
    setBusy(true)
    const { data, error } = await sb.rpc('zt_buy_item', { p_item: it.id, p_pay: o.pay })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    if (!data.ok) return toast(data.reason, '🤔')
    setOwned(new Set([...owned, it.id]))
    sfx('done')
    if (it.slot === 'entrance') entranceBurst(it.glyphs?.[0] || '🎉')
    else confetti({ count: it.tier === 'mythic' ? 260 : it.tier === 'legendary' ? 180 : 100, emoji: it.glyphs?.[0] })
    toast(`Big W! ${it.name} unlocked and equipped`, '🛍️')
    await refreshMe()
  }
  const equip = async (s: Slot, id: string | null) => {
    const { error } = await sb.rpc('zt_equip', { p_slot: s, p_item: id })
    if (error) return toast(error.message, '⚠️')
    sfx('tick')
    await refreshMe()
  }

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between">
        <h1 style={{ margin: 0 }}>Swag shop</h1>
        <WalletBar />
      </div>
      <div className="tiny sub" style={{ marginTop: -8 }}>
        Common and rare: <CurIco c="aura" /> aura. Epic: aura <b>or</b> <CurIco c="zc" /> ZeeTCoin. Legendary: <CurIco c="zp" /> ZP <b>or</b> ZeeTCoin. Mythic: ZP <b>and</b> ZeeTCoin together. Tap your wallet to see how to earn each one.
      </div>

      <BotKeyCard />
      <OilCard />

      <motion.div className="card" style={{ position: 'relative', overflow: 'hidden' }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <CardFx flair={preview} />
        {preview.holo_fx && sel?.slot === 'holo_fx' && (
          <div className="shop-holo">
            <HoloFlip
              key={preview.holo_fx}
              art={{ image: me.header_url, glow: me.color }}
              preset={preview.holo_fx.replace('ho_', '') as HoloPreset}
              intensity={0.85}
              glare={0.5}
              edgeSparkle={0.8}
              tiltMax={14}
              radius={18}
              shadow={false}
              front={
                <div className="mini-holo" style={{ ['--pc' as string]: me.color }}>
                  <Avatar emoji={me.avatar} color={me.color} size={64} url={me.avatar_url} flair={preview} />
                  <b><Name p={{ display_name: me.display_name, flair: preview }} /></b>
                  <span className="tiny sub">Tilt or drag me</span>
                </div>
              }
              back={null}
            />
          </div>
        )}
        {preview.header_fx && (
          <div className="shop-hdfx">
            <HeaderFx key={preview.header_fx} id={preview.header_fx} />
          </div>
        )}
        <div className="shop-hero" style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ padding: 18 }}>
            <Avatar emoji={me.avatar} color={me.color} size={96} url={me.avatar_url} flair={preview} />
          </div>
          <div className="info grow">
            <div style={{ fontSize: '1.5em' }}>
              <Name p={{ display_name: me.display_name, flair: preview }} />
            </div>
            <TitleTag flair={preview} />
            <div className="tiny sub" style={{ marginTop: 6 }}>
              {ownedCount} drip owned · collection worth <Ico e="✨" /> {fmtPts(me.flair_value || 0)}
            </div>
            {item(preview.bubble)?.v && (
              <div className="bubble-prev" style={{ background: item(preview.bubble)!.v, display: 'inline-block', marginTop: 6 }}>
                hey, you joining? 👀
              </div>
            )}
          </div>
        </div>
        {sel && <div className="tiny sub" style={{ position: 'relative', zIndex: 1 }}>Previewing <b>{sel.name}</b></div>}
      </motion.div>

      {next && (
        <div className="card">
          <div className="row between small">
            <span>Next up: <b>{next.name}</b> <span className={'tier-' + next.tier}>· {TIERS[next.tier].name}</span></span>
            <span className="sub"><Ico e="✨" /> {fmtPts(next.price - me.points)} to go</span>
          </div>
          <div className="xpbar thin" style={{ height: 8 }}>
            <motion.i initial={{ width: 0 }} animate={{ width: Math.min(100, (me.points / next.price) * 100) + '%' }} transition={{ duration: 0.9 }} />
          </div>
          <div className="tiny sub" style={{ marginTop: 4 }}>Workout rooms earn the fastest: about 1,200 aura an hour, up to 3,000 when you're locked in with a streak and the gang.</div>
        </div>
      )}

      <SectionTabs
        value={slot}
        onChange={(v) => { setSlot(v); setSel(null) }}
        groups={SLOT_GROUPS.map((g) => ({ id: g.id, label: g.label, items: SLOTS.filter((s) => g.ids.includes(s.id)).map((s) => [s.id, s.icon + ' ' + s.name] as [Slot, string]) }))}
      />
      <div className="small sub" style={{ marginTop: -6 }}>{SLOTS.find((s) => s.id === slot)!.desc}</div>

      <div className="shop-grid">
        {items.map((it, i) => {
          const has = owned.has(it.id)
          const on = flair[it.slot] === it.id
          const opts = payOptions(it)
          const can = opts.some((o) => canPay(o, me))
          const streakLock = it.req_streak && me.best_streak < it.req_streak
          return (
            <motion.button
              key={it.id}
              className={'shopcell ' + it.tier + (sel?.id === it.id ? ' sel' : '') + (on ? ' equipped' : '')}
              onClick={() => setSel(sel?.id === it.id ? null : it)}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.03, 0.4) }}
              whileTap={{ scale: 0.95 }}
            >
              <span className="tierbar" style={{ background: TIERS[it.tier].color }} />
              <Swatch it={it} me={me} flair={flair} />
              <b className="small">{it.name}</b>
              <span className="tiny" style={{ color: TIERS[it.tier].color, fontWeight: 800 }}>{TIERS[it.tier].name}</span>
              {has ? (
                <span className="tiny sub">{on ? 'Equipped' : 'Owned'}</span>
              ) : streakLock ? (
                <span className="tiny"><Ico e="🔥" /> {it.req_streak}-day streak · <CurIco c={itemCur(it)} /> {shortPts(itemCost(it))}</span>
              ) : (
                <span className={'price' + (can ? '' : ' cant')}><PriceTag opts={opts} short /></span>
              )}
            </motion.button>
          )
        })}
      </div>

      <AnimatePresence>
        {sel && (
          <motion.div className="card row" style={{ position: 'sticky', bottom: 84, zIndex: 5, gap: 10 }} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}>
            <div className="grow" style={{ minWidth: 0 }}>
              <b>{sel.name}</b>
              <div className="tiny sub">{TIERS[sel.tier].name} · {SLOTS.find((s) => s.id === sel.slot)!.name}</div>
            </div>
            {owned.has(sel.id) ? (
              flair[sel.slot] === sel.id ? (
                <button className="btn" onClick={() => equip(sel.slot, null)}>Take off</button>
              ) : (
                <button className="btn primary" onClick={() => equip(sel.slot, sel.id)}>Equip</button>
              )
            ) : sel.req_streak && me.best_streak < sel.req_streak ? (
              <button className="btn" disabled>Needs {sel.req_streak}-day streak</button>
            ) : off.has(sel.id) ? (
              <button className="btn" disabled>Not for sale</button>
            ) : (
              <div className="col" style={{ gap: 6, alignItems: 'stretch' }}>
                {payOptions(sel).map((o) =>
                  canPay(o, me) ? (
                    <button key={o.pay} className={'btn' + (o.pay === 'main' ? ' primary' : '')} disabled={busy} onClick={() => buy(sel, o)}>Buy · <Parts parts={o.parts} /></button>
                  ) : (
                    <button key={o.pay} className="btn" disabled>Need <Parts parts={shortBy(o, me)} /> more</button>
                  )
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const fmtAmt = (p: Part) => (p.c === 'zc' ? fmtZc(p.n) : fmtPts(p.n))
/** "✨ 100,000" or "⚡ 900 + 🪙 9,000" */
function Parts({ parts, short }: { parts: Part[]; short?: boolean }) {
  return (
    <>
      {parts.map((p, i) => (
        <span key={p.c} style={{ whiteSpace: 'nowrap' }}>
          {i > 0 && ' + '}
          <CurIco c={p.c} /> {short ? shortPts(Math.ceil(p.n)) : fmtAmt(p)}
          {p.c !== 'aura' ? ' ' + CUR[p.c].short : ''}
        </span>
      ))}
    </>
  )
}
/** an item's price: one way, "x or y" when either currency works, "x + y" when it takes both */
export function PriceTag({ opts, short }: { opts: PayOpt[]; short?: boolean }) {
  return (
    <>
      {opts.map((o, i) => (
        <span key={o.pay}>
          {i > 0 && <span className="sub"> or </span>}
          <Parts parts={o.parts} short={short} />
        </span>
      ))}
    </>
  )
}

function Swatch({ it, me, flair }: { it: ShopItem; me: NonNullable<ReturnType<typeof app.get>['me']>; flair: Flair }) {
  const f: Flair = { ...flair, [it.slot]: it.id }
  if (it.slot === 'frame' || it.slot === 'avatar_fx' || it.slot === 'avatar_deco')
    return (
      <div className="shop-swatch">
        <Avatar emoji={me.avatar} color={me.color} size={48} url={me.avatar_url} flair={it.slot === 'frame' ? { frame: it.id } : it.slot === 'avatar_deco' ? { avatar_deco: it.id, frame: flair.frame } : { avatar_fx: it.id, frame: flair.frame }} />
      </div>
    )
  if (it.slot === 'name_color' || it.slot === 'name_fx')
    return (
      <div className="shop-swatch" style={{ fontSize: '1.15em', maxWidth: '100%', overflow: 'hidden' }}>
        <Name p={{ display_name: me.display_name, flair: it.slot === 'name_color' ? { name_color: it.id } : { name_fx: it.id, name_color: flair.name_color } }} />
      </div>
    )
  if (it.slot === 'title')
    return (
      <div className="shop-swatch">
        <TitleTag flair={f} />
      </div>
    )
  if (it.slot === 'card_fx' || it.slot === 'profile_fx')
    return (
      <div className="shop-swatch" style={{ position: 'relative', width: '100%', borderRadius: 12, overflow: 'hidden', background: 'var(--bg2)' }}>
        {it.slot === 'card_fx' ? <CardFx flair={{ card_fx: it.id }} /> : <ProfileFx flair={{ profile_fx: it.id }} />}
      </div>
    )
  if (it.slot === 'header_fx' || it.slot === 'holo_fx')
    return <div className="shop-swatch hd-swatch" style={{ background: it.v }} />
  if (it.slot === 'bubble')
    return (
      <div className="shop-swatch">
        <span className="bubble-prev" style={{ background: it.v }}>yo 👋</span>
      </div>
    )
  return (
    <div className="shop-swatch" style={{ fontSize: 40 }}>
      {it.glyphs?.[0] || '🎉'}
    </div>
  )
}
