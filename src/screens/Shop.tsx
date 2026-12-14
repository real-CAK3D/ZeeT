import { useEffect, useMemo, useState } from 'react'
import { BotKeyCard, OilCard } from '../ui/BotKey'
import { AnimatePresence, motion } from 'motion/react'
import { sb } from '../lib/supabase'
import { app, toast, refreshMe } from '../lib/app'
import { shopLive, SHOP, SLOTS, TIERS, fmtPts, shortPts, item, itemCur, itemCost, balFor, type Flair, type ShopItem, type Slot } from '../lib/shop'
import { WalletBar, CurIco } from '../ui/Wallet'
import { Avatar, Name, TitleTag, confetti, PointsCounter } from '../ui/kit'
import { CardFx, ProfileFx } from '../ui/ProfileCard'
import { sfx } from '../lib/sounds'
import { BadgeMarket } from '../ui/Badges'
import { Exchange } from '../ui/Exchange'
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
          <Exchange />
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

  const buy = async (it: ShopItem) => {
    const zp = itemCur(it) === 'zp'
    if (!confirm(`Buy ${it.name} for ${fmtPts(itemCost(it))} ${zp ? 'ZeeT Points' : 'aura'}? ${zp ? 'ZP' : 'Aura'} can't be refunded.`)) return
    setBusy(true)
    const { data, error } = await sb.rpc('zt_buy_item', { p_item: it.id })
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
        <WalletBar only={['aura', 'zp']} />
      </div>
      <div className="tiny sub" style={{ marginTop: -8 }}>Common to epic drip costs aura. Legendary and mythic drip costs <Ico e="⚡" /> ZeeT Points, which you get from levelling up and badges.</div>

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
          const can = balFor(it, me) >= itemCost(it)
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
                <span className={'price' + (can ? '' : ' cant')}><CurIco c={itemCur(it)} /> {fmtPts(itemCost(it))}{itemCur(it) === 'zp' ? ' ZP' : ''}</span>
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
            ) : balFor(sel, me) >= itemCost(sel) ? (
              <button className="btn primary" disabled={busy} onClick={() => buy(sel)}>Buy · <CurIco c={itemCur(sel)} /> {fmtPts(itemCost(sel))}{itemCur(sel) === 'zp' ? ' ZP' : ''}</button>
            ) : (
              <button className="btn" disabled>Need <CurIco c={itemCur(sel)} /> {fmtPts(itemCost(sel) - balFor(sel, me))} more{itemCur(sel) === 'zp' ? ' ZP' : ''}</button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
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
