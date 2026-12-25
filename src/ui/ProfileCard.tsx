import { appLink } from '../lib/embed'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BigName, BIG_NAME_FX } from './BigName'
import { useBack } from '../lib/back'
import { SocialPreviews } from './SocialPreview'
import { AnimatePresence, motion } from 'motion/react'
import { sb, type Profile } from '../lib/supabase'
import { app, toast, copyText, sendToUserLive, refreshMe } from '../lib/app'
import { levelFor, xpForLevel } from '../lib/theme'
import { gamerCardImg, gamerCardLink, gamerCards } from '../lib/gamercard'
import { ZeetCard } from './ZeetCard'
import { Embed } from './Embed'
import { Mark, VouchButton, canVouch } from './Verify'
import { BADGES, GIFTS, SOCIALS, TAG_PLATFORMS, TIER_COLOR, giftEmoji, iconUrl, socialHandle, streakMult, titleFor } from '../lib/levels'
import { Avatar, Name, Sheet, TitleTag, RoleBadges, confetti } from './kit'
import { BadgeShelf } from './Badges'
import { ReportSheet } from './Support'
import { cardTheme, item, shortPts, type Flair } from '../lib/shop'
import { NowPlayingLine } from './NowPlaying'
import { sfx } from '../lib/sounds'
import { Ico } from './icons'
import { settings } from '../lib/settings'
import { HeaderFx } from '../fx/HeaderFx'
import HoloFlip, { type HoloPreset } from '../fx/HoloFlip'
import { holoTune } from '../lib/holo'
import { StatusLine } from './StatusEditor'
import { pingUser, pingWord } from '../lib/ping'
import { openDrop } from './Drops'
import { Brush } from 'lucide-react'

type Extra = { friends: number; mutual: number; rooms_shared: number; is_friend: boolean }
type GiftRow = { id: number; from_id: string; gift: string; note: string; created_at: string }

const hrs = (m: number) => (m >= 60 ? `${Math.round(m / 6) / 10}h` : `${m}m`)

/** animated background layer for a profile card (from the swag shop) */
export function CardFx({ flair }: { flair?: Flair | null }) {
  const it = item(flair?.card_fx)
  if (!it) return null
  return (
    <div className={'cardfx cardfx-' + it.id} aria-hidden>
      {it.glyphs?.map((g, i) => (
        <b key={i} style={{ ['--i' as string]: i }}>{g}</b>
      ))}
    </div>
  )
}

/** Profile effect (swag shop): a quick animation over the whole card that plays when it opens,
 *  then again every few seconds. Pure CSS; each particle gets its own spread from its index. */
export function ProfileFx({ flair }: { flair?: Flair | null }) {
  const it = item(flair?.profile_fx)
  if (!it) return null
  return (
    <div className={'pfx pfx-' + it.id} aria-hidden>
      {Array.from({ length: 16 }, (_, i) => (
        <i
          key={i}
          style={{
            ['--i' as string]: i,
            ['--x' as string]: ((i * 37) % 100) + '%',
            ['--dx' as string]: ((i * 53) % 180) - 90 + 'px',
            ['--dy' as string]: -(70 + ((i * 29) % 130)) + 'px',
            ['--d' as string]: (i % 8) * 0.07 + 's',
            ['--h' as string]: (i * 47) % 360
          }}
        />
      ))}
    </div>
  )
}

/** hosts the pop-up; listens for window 'zeet:profile' (detail = user id) */
export function ProfileCardHost() {
  const [uid, setUid] = useState<string | null>(null)
  useEffect(() => {
    const open = (e: Event) => setUid((e as CustomEvent).detail)
    window.addEventListener('zeet:profile', open)
    return () => window.removeEventListener('zeet:profile', open)
  }, [])
  return <AnimatePresence>{uid && <ProfileCard key={uid} uid={uid} onClose={() => setUid(null)} />}</AnimatePresence>
}

function ProfileCard({ uid, onClose }: { uid: string; onClose: () => void }) {
  useBack(true, onClose)
  const s = app.use()
  const isMe = uid === s.userId
  const cached = isMe ? s.me : s.friends.find((f) => f.profile.id === uid)?.profile
  const [p, setP] = useState<Profile | null>(cached || null)
  const [extra, setExtra] = useState<Extra | null>(null)
  const [gifts, setGifts] = useState<GiftRow[]>([])
  const [giftOpen, setGiftOpen] = useState(false)
  const [pinging, setPinging] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [tab, setTab] = useState<'about' | 'badges' | 'gifts'>('about')
  const [flipped, setFlipped] = useState(false)
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null)
  const swiped = useRef(0)
  const [gcOpen, setGcOpen] = useState(false)
  const vswipe = useRef<{ x: number; y: number; ok: boolean } | null>(null)
  const anim = settings.use((x) => x.animations)

  const load = () => {
    sb.from('zt_profiles').select('*').eq('id', uid).maybeSingle().then(({ data }) => data && setP(data as Profile))
    sb.rpc('zt_profile_extra', { p_user: uid }).then(({ data }) => data && setExtra(data))
    sb.from('zt_gifts').select('id,from_id,gift,note,created_at').eq('to_id', uid).order('created_at', { ascending: false }).limit(60).then(({ data }) => setGifts((data as GiftRow[]) || []))
  }
  useEffect(() => {
    load()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const g = () => load()
    window.addEventListener('keydown', k)
    window.addEventListener('zeet:gift', g)
    return () => {
      window.removeEventListener('keydown', k)
      window.removeEventListener('zeet:gift', g)
    }
  }, [uid])
  useEffect(() => {
    if (isMe && s.me) setP(s.me)
  }, [isMe, s.me])

  const friendRow = s.friends.find((f) => f.profile.id === uid)
  const isFriend = friendRow?.status === 'accepted'
  const online = s.online[uid]
  const nameOf = (id: string) => (id === s.userId ? 'You' : s.friends.find((f) => f.profile.id === id)?.profile.display_name || 'Someone')

  const shineSetting = settings.use((x) => x.holoShine)
  const giftCounts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const g of gifts) c[g.gift] = (c[g.gift] || 0) + 1
    return Object.entries(c).sort((a, b) => (GIFTS.find((x) => x.id === b[0])?.cost || 0) - (GIFTS.find((x) => x.id === a[0])?.cost || 0))
  }, [gifts])

  if (!p)
    return (
      <motion.div className="backdrop pcard-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
        <div className="pcard loading">Cooking…</div>
      </motion.div>
    )

  const lvl = levelFor(p.xp)
  const lo = xpForLevel(lvl)
  const hi = xpForLevel(lvl + 1)
  const pct = Math.min(1, (p.xp - lo) / Math.max(1, hi - lo))
  const earned = BADGES.filter((b) => b.has(p))
  const showcased = (p.showcase || []).map((id) => BADGES.find((b) => b.id === id)).filter((b): b is (typeof BADGES)[number] => !!b && b.has(p))
  const topBadges = showcased.length ? showcased : earned.slice(-3).reverse()
  const tagsVisible = isMe || isFriend || p.tags_public
  const tags = Object.entries(p.gamertags || {}).filter(([, v]) => v)
  const socials = (p.socials || []).filter((x) => x.handle)
  const ring = 2 * Math.PI * 52
  const style = p.card_style || 'default'
  const theme = cardTheme(p.flair)

  // the holo card runs with React Bits HoloCard's own defaults; a bought holo style picks the foil pattern
  const holoKey = p.flair?.holo_fx?.replace('ho_', '') as HoloPreset | undefined
  const shine = shineSetting !== false
  const tune = holoTune(p.holo)
  const hasGamerCard = p.zcard !== false || gamerCards(p).length > 0
  const flipBtn = (label: string) => (
    <button className="btn sm pc-flip" data-help="flip-card" onClick={() => { sfx('tick'); setFlipped((v) => !v) }}>
      ↻ {label}
    </button>
  )

  const front = (
      <div className={'pcard style-' + style + (theme ? ' themed' : '')} style={{ ['--pc' as string]: p.color, ...(theme ? { ['--ct1' as string]: theme[0], ['--ct2' as string]: theme[1] } : {}) }}>
        <CardFx flair={p.flair} />
        <ProfileFx flair={p.flair} />
        {p.flair?.header_fx && (
          <div className="pc-hdbg">
            <HeaderFx id={p.flair.header_fx} />
          </div>
        )}
        <div className={'pc-header' + (p.flair?.header_fx ? ' has-fx' : '')} style={p.header_url && !p.flair?.header_fx ? { backgroundImage: `url(${p.header_url})` } : undefined}>
          {!p.flair?.header_fx && !p.header_url && <div className="pc-header-art" />}
          <button className="iconbtn pc-close" onClick={onClose} aria-label="Close">✕</button>
          {!isMe && (
            <button className="iconbtn pc-report" onClick={() => setReportOpen(true)} data-help="report" aria-label={'Report ' + p.display_name} title="Report">
              <Ico e="🚩" />
            </button>
          )}
          {p.active_streak > 1 && (
            <motion.div className="pc-streak" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.35, type: 'spring' }}>
              <Ico e="🔥" /> {p.active_streak}
            </motion.div>
          )}
        </div>

        <div className="pc-id">
          <motion.div className="pc-ava" initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.1, type: 'spring', stiffness: 220 }}>
            <svg viewBox="0 0 120 120" className="pc-ring">
              <circle cx="60" cy="60" r="52" className="track" />
              <motion.circle
                cx="60"
                cy="60"
                r="52"
                className="fill"
                strokeDasharray={ring}
                initial={{ strokeDashoffset: ring }}
                animate={{ strokeDashoffset: ring * (1 - pct) }}
                transition={{ delay: 0.3, duration: 1.1, ease: 'easeOut' }}
              />
            </svg>
            <Avatar emoji={p.avatar} color={p.color} size={92} url={p.avatar_url} online={!!online && !online.room} live={!!online?.room} flair={p.flair} />
            <motion.span className="pc-lvl" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.5, type: 'spring' }}>
              {lvl}
            </motion.span>
          </motion.div>
          <div className="pc-names">
            {p.flair?.name_fx && BIG_NAME_FX.has(p.flair.name_fx) ? (
              <BigName fx={p.flair.name_fx} text={p.display_name} photo={p.avatar_url} color={p.color} fallback={<h2><Name p={p} /></h2>} />
            ) : (
              <h2>
                <Name p={p} />
              </h2>
            )}
            <RoleBadges p={p} size={58} />
            <TitleTag flair={p.flair} burst />
            <div className="sub">
              @{p.handle}
              {p.pronouns && <> · {p.pronouns}</>}
            </div>
            <div className="pc-title">
              {titleFor(lvl)} · {p.xp.toLocaleString()} XP
              {p.active_streak >= 3 && <span className="chip tiny">{streakMult(p.active_streak)}× streak</span>}
            </div>
          </div>
        </div>

        {online?.room && online.roomName && (
          <div className="pc-live">
            <span className="live-dot" /> In <b>{online.roomName}</b>
          </div>
        )}
        <StatusLine p={p} className="pc-status" />
        <div style={{ padding: '0 16px' }}>
          <NowPlayingLine p={p} noStatus />
        </div>

        {topBadges.length > 0 && (
          <div className="pc-badges">
            {topBadges.map((b, i) => (
              <motion.div key={b.id} className="pc-badge" style={{ borderColor: TIER_COLOR[b.tier] }} title={b.name + ' — ' + b.desc} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.4 + i * 0.08 }}>
                <Ico e={b.icon} />
              </motion.div>
            ))}
          </div>
        )}

        <div className="pc-actions">
          {isMe ? (
            <button
              className="btn sm"
              onClick={() => {
                onClose()
                // land on the Profile section, whether Settings is already open or not
                sessionStorage.setItem('zeet:settings-sec', 'profile')
                app.set({ tab: 'settings' })
                setTimeout(() => window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'profile' })), 50)
              }}
            >
              <Ico e="✏" /> Edit profile
            </button>
          ) : null}
          {(isMe || Object.keys(p.flair || {}).length > 0) && (
            <button
              className="btn sm"
              onClick={() => {
                onClose()
                app.set({ tab: 'shop' })
              }}
            >
              <Ico e="🛍" /> {isMe ? 'Swag shop' : 'Get drip like this'}
            </button>
          )}
          {isMe ? null : (
            <>
              {isFriend && (
                <button
                  className="btn sm"
                  onClick={() => {
                    onClose()
                    app.set((st) => ({ tab: 'chats', openDM: uid, unread: { ...st.unread, [uid]: 0 } }))
                  }}
                >
                  <Ico e="💬" /> Message
                </button>
              )}
              <button className="btn sm primary" onClick={() => setGiftOpen(true)}><Ico e="🎁" /> Gift</button>
              {isFriend && (
                <button
                  className="btn sm"
                  onClick={() => {
                    sendToUserLive(uid, 'nudge', {})
                    toast('Nudged', '👉')
                  }}
                >
                  <Ico e="👉" /> Nudge
                </button>
              )}
              {isFriend && (
                <button
                  className="btn sm"
                  disabled={pinging}
                  onClick={async () => {
                    setPinging(true)
                    const r = await pingUser(uid).finally(() => setPinging(false))
                    toast(r ? `Ping: ${r.median} ms (${pingWord(r.median).word})${r.jitter ? `, jumps ±${r.jitter}` : ''}` : "No answer. They're offline, ghost, or ZeeT is closed", '📶')
                  }}
                >
                  <Ico e="📶" /> {pinging ? 'Pinging…' : 'Ping'}
                </button>
              )}
              {isFriend && (
                <button className="btn sm" onClick={() => { onClose(); openDrop(uid) }}>
                  <Ico i={Brush} /> Drop
                </button>
              )}
              {!friendRow && (
                <button
                  className="btn sm"
                  onClick={async () => {
                    const { addFriend } = await import('../lib/app')
                    addFriend(p.friend_code)
                  }}
                >
                  <Ico e="➕" /> Add to gang
                </button>
              )}
            </>
          )}
        </div>
        <div className="pc-fliprow">
          {flipBtn('Flip or swipe for stats, badges & gifts')}
        </div>
        {hasGamerCard && (
          <button className="pc-gcbtn" onClick={() => { sfx('tick'); setGcOpen(true) }} aria-label="Open gamer card">
            <Ico e="⬆" /> <span>Swipe up for gamer card</span>
          </button>
        )}
      </div>
  )

  const back = (
      <div className={'pcard pc-back style-' + style} style={{ ['--pc' as string]: p.color }}>
        <div className="pc-backhead">
          <Avatar emoji={p.avatar} color={p.color} size={40} url={p.avatar_url} flair={p.flair} />
          <div className="grow" style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: 'block' }}><Name p={p} /></b>
            <span className="tiny sub ellipsis" style={{ display: 'block' }}>@{p.handle} · Lv {lvl}</span>
          </div>
          {flipBtn('Front')}
          <button className="iconbtn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="seg pc-tabs">
          {(['about', 'badges', 'gifts'] as const).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t === 'about' ? 'Lore' : t === 'badges' ? `Badges ${earned.length}` : `Gifts ${gifts.length}`}
            </button>
          ))}
        </div>

        <div className="pc-body">
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.18 }}>
              {tab === 'about' && (
                <div className="stack">
                  {p.about && <p className="pc-about">{p.about}</p>}
                  <div className="pc-stats">
                    <Stat icon="💪" v={hrs(p.mins_workout)} l="Workout" />
                    <Stat icon="📚" v={hrs(p.mins_study)} l="Study" />
                    <Stat icon="🎮" v={hrs(p.mins_gaming)} l="Gaming" />
                    <Stat icon="🛋️" v={hrs(p.mins_chill)} l="Chill" />
                    <Stat icon="💬" v={p.msgs_sent.toLocaleString()} l="Messages" />
                    <Stat icon="🔥" v={String(p.best_streak)} l="Best streak" />
                    <Stat icon="🤝" v={String(extra?.friends ?? '–')} l="Gang" />
                    {!isMe && <Stat icon="👯" v={String(extra?.mutual ?? '–')} l="Mutual" />}
                    {!isMe && <Stat icon="🏠" v={String(extra?.rooms_shared ?? '–')} l="Shared rooms" />}
                    <Stat icon="🎁" v={String(p.gifts_received)} l="Gifts got" />
                    <Stat icon="💎" v={shortPts(p.flair_value || 0)} l="Drip value" />
                    <Stat icon="✨" v={shortPts(p.points_earned || 0)} l="Aura earned" />
                  </div>
                  {tags.length > 0 &&
                    (tagsVisible ? (
                      <div>
                        <div className="label">Gamertags</div>
                        <div className="pc-tags">
                          {tags.map(([id, v]) => {
                            const pl = TAG_PLATFORMS.find((x) => x.id === id)
                            if (!pl) return null
                            return (
                              <div key={id} className="pc-tag" style={{ background: pl.color }}>
                                {pl.slug ? <img src={iconUrl(pl.slug)} alt="" width={18} height={18} onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : <span style={{ fontSize: 18 }}>{pl.emoji}</span>}
                                <div className="grow" style={{ minWidth: 0 }}>
                                  <div className="tiny" style={{ opacity: 0.8 }}>{pl.name} <Mark method={p.verified?.[id]} size={13} /></div>
                                  <b className="ellipsis">{v}</b>
                                </div>
                                {isFriend && !isMe && !p.verified?.[id] && canVouch(id) && <VouchButton user={p.id} platform={id} />}
                                <button
                                  className="iconbtn sm"
                                  aria-label={'Copy ' + pl.name}
                                  onClick={() => {
                                    copyText(v, `Copied ${pl.name} tag`)
                                  }}
                                >
                                  <Ico e="📋" />
                                </button>
                                {pl.link && (
                                  <a className="iconbtn sm" href={pl.link(v)} target="_blank" rel="noreferrer" aria-label={'Open ' + pl.name}>
                                    <Ico e="↗" />
                                  </a>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="tiny sub"><Ico e="🔒" /> Gamertags are visible to the gang</div>
                    ))}
                  {socials.length > 0 && (
                    <div>
                      <div className="label">Socials</div>
                      {socials.some((x) => !p.verified?.[x.id]) && <div className="tiny sub" style={{ marginBottom: 6 }}>No check mark = not verified, so it might not be them.</div>}
                      <div className="pc-socials">
                        {socials.map((x, i) => {
                          const so = SOCIALS.find((y) => y.id === x.id)
                          if (!so) return null
                          const h = socialHandle(x.handle)
                          if (!h) return null
                          const url = appLink(so.url(h))
                          const label = so.id === 'website' ? h.replace(/^https?:\/\//, '').replace(/\/$/, '') : '@' + h
                          return (
                            <motion.a
                              key={i}
                              href={url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="pc-social"
                              title={so.name + ': ' + label + (p.verified?.[x.id] ? ' (verified)' : ' (not verified)')}
                              aria-label={`${so.name}: ${label}, ${p.verified?.[x.id] ? 'verified' : 'not verified'}`}
                              whileTap={{ scale: 0.95 }}
                              // open it ourselves: the card's swipe and tilt handlers must never eat this tap
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(url, '_blank', 'noopener,noreferrer') }}
                            >
                              <span className="pc-social-ic" style={{ background: so.color }}>{so.slug ? <img src={iconUrl(so.slug)} alt="" width={16} height={16} /> : <Ico e="🌐" />}</span>
                              <span className="ellipsis">{label}</span>
                              <Mark method={p.verified?.[x.id]} />
                            </motion.a>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {p.show_streaming !== false && p.streaming?.url && Date.now() - p.streaming.at < 6 * 3600e3 && <Embed url={p.streaming.url} label={'LIVE: ' + p.streaming.title} />}
                  {(p.pins?.length || 0) > 0 && <div><div className="label">Pinned</div>{p.pins!.map((u) => <Embed key={u} url={u} />)}</div>}
                  <SocialPreviews socials={socials} twitchTag={tagsVisible ? (p.gamertags as Record<string, string> | null)?.twitch : undefined} />
                  {p.birthday && <div className="tiny sub"><Ico e="🎂" /> Birthday {new Date(p.birthday + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</div>}
                </div>
              )}
              {tab === 'badges' && (
                <>
                <BadgeShelf uid={uid} isMe={isMe} onClose={onClose} />
                <div className="label" style={{ marginTop: 14 }}>Achievements</div>
                <div className="pc-badgegrid">
                  {BADGES.map((b) => {
                    const has = b.has(p)
                    const pr = b.progress?.(p)
                    return (
                      <div key={b.id} className={'pc-bcell' + (has ? ' has' : '')} style={has ? { borderColor: TIER_COLOR[b.tier] } : undefined}>
                        <div className="pc-bicon"><Ico e={has ? b.icon : "🔒"} /></div>
                        <b className="tiny">{b.name}</b>
                        <div className="tiny sub">{b.desc}</div>
                        {!has && pr && (
                          <div className="xpbar thin">
                            <i style={{ width: Math.min(100, (pr[0] / pr[1]) * 100) + '%' }} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                </>
              )}
              {tab === 'gifts' && (
                <div className="stack">
                  {giftCounts.length === 0 && <div className="sub center" style={{ padding: 20 }}>No gifts yet, no cap{!isMe && '. Be the first!'}</div>}
                  {giftCounts.length > 0 && (
                    <div className="pc-giftwall">
                      {giftCounts.map(([g, n], i) => (
                        <motion.div key={g} className="pc-gift" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.04, type: 'spring' }}>
                          <span>{giftEmoji(g)}</span>
                          {n > 1 && <i>×{n}</i>}
                        </motion.div>
                      ))}
                    </div>
                  )}
                  {gifts.slice(0, 12).map((g) => (
                    <div key={g.id} className="row tiny" style={{ gap: 8 }}>
                      <span style={{ fontSize: 18 }}>{giftEmoji(g.gift)}</span>
                      <span className="grow">
                        <b>{nameOf(g.from_id)}</b>
                        {g.note && <span className="sub"> · “{g.note}”</span>}
                      </span>
                      <span className="sub">{new Date(g.created_at).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
  )

  return (
    <motion.div className="backdrop pcard-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="pcard-outer"
        initial={{ y: 60, scale: 0.85, rotateX: 18, opacity: 0 }}
        animate={{ y: 0, scale: 1, rotateX: 0, opacity: 1 }}
        exit={{ y: 40, scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', damping: 20, stiffness: 260 }}
        onClick={(e) => e.stopPropagation()}
        // swipe sideways to flip the card. Flips as soon as the swipe is clear (during the move), because phones can
        // cancel the touch before the finger lifts. CSS gives the card touch-action: pan-y so sideways drags reach us.
        onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() } }}
        onPointerMove={(e) => {
          const s0 = swipe.current
          if (!s0) return
          const dx = e.clientX - s0.x, dy = e.clientY - s0.y
          if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) { swipe.current = null; return }
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            swipe.current = null; swiped.current = performance.now(); sfx('whoosh'); setFlipped((v) => !v)
          }
        }}
        onPointerUp={() => { swipe.current = null }}
        // a swipe that ends over a button shouldn't also press it
        onClickCapture={(e) => { if (performance.now() - swiped.current < 500) { e.stopPropagation(); e.preventDefault() } }}
        onPointerCancel={() => { swipe.current = null }}
        // swipe up on the front face opens the gamer card (only when the face isn't mid-scroll)
        onTouchStart={(e) => {
          const t = e.touches[0]
          const face = (e.target as HTMLElement).closest('.pcard') as HTMLElement | null
          const atEnd = !face || face.scrollHeight - face.scrollTop - face.clientHeight < 4
          vswipe.current = { x: t.clientX, y: t.clientY, ok: !flipped && hasGamerCard && atEnd && e.touches.length === 1 }
        }}
        onTouchEnd={(e) => {
          const s0 = vswipe.current
          vswipe.current = null
          const t = e.changedTouches[0]
          if (!s0?.ok || !t) return
          const dx = t.clientX - s0.x, dy = t.clientY - s0.y
          if (dy < -70 && Math.abs(dy) > Math.abs(dx) * 1.5) { swiped.current = performance.now(); sfx('whoosh'); setGcOpen(true) }
        }}
      >
        <HoloFlip
          front={front}
          back={back}
          flipped={flipped}
          art={{ image: !p.flair?.header_fx ? p.header_url : null, glow: p.color, galaxy: style === 'galaxy' }}
          preset={holoKey || 'rainbow'}
          intensity={shine ? tune.shine : 0}
          glare={shine ? tune.glare : 0}
          edgeSparkle={shine ? tune.edge : 0}
          frame={tune.border}
          foilColor={tune.foil}
          scale={tune.size}
          hoverScale={1}
          radius={28}
          shadow={false}
          idle={false}
          tiltMax={anim && shine ? tune.tilt : 4}
        />
        {/* the holo switch lives in the card's lower-left corner */}
        <button className={'iconbtn pc-shine' + (shine ? ' on' : '')} onClick={() => settings.set({ holoShine: !shine })} aria-label={shine ? 'Turn holo shine off' : 'Turn holo shine on'} title="Holo shine"><Ico e="✨" /></button>
      </motion.div>
      <GamerCardSheet open={gcOpen} onClose={() => setGcOpen(false)} p={p} isMe={isMe} onRefresh={load} />
      {!isMe && <GiftSheet open={giftOpen} onClose={() => setGiftOpen(false)} to={p} onSent={load} />}
      {!isMe && reportOpen && <ReportSheet target={p} onClose={() => setReportOpen(false)} />}
    </motion.div>
  )
}

/** the gamer card panel: the ZeeT card first, then any Exophase cards. Refreshes while open so "now playing" stays live */
function GamerCardSheet({ open, onClose, p, isMe, onRefresh }: { open: boolean; onClose: () => void; p: Profile; isMe: boolean; onRefresh: () => void }) {
  useEffect(() => {
    if (!open) return
    onRefresh()
    const t = setInterval(onRefresh, 30000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const ex = gamerCards(p)
  return (
    <Sheet open={open} onClose={onClose} title={`${p.display_name}'s gamer card`}>
      <div className="col" style={{ gap: 12 }}>
        {p.zcard !== false && <ZeetCard p={p} canSave={isMe} live />}
        {ex.map((g, i) => (
          <a
            key={g.id + i}
            className="gamercard-link"
            href={gamerCardLink(g)}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`${p.display_name}'s ${g.label ? g.label + ' ' : ''}Exophase gamer card. Opens Exophase`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(gamerCardLink(g), '_blank', 'noopener,noreferrer') }}
          >
            {g.label && <span className="gamercard-tag">{g.label}</span>}
            <img className="gamercard-img" src={gamerCardImg(g)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => ((e.currentTarget.parentElement as HTMLElement).style.display = 'none')} />
          </a>
        ))}
        {isMe && <div className="tiny sub center">Change what shows here in Settings, Profile, Gamer cards.</div>}
      </div>
    </Sheet>
  )
}

function Stat({ icon, v, l }: { icon: string; v: string; l: string }) {
  return (
    <div className="pc-stat">
      <span><Ico e={icon} /></span>
      <b>{v}</b>
      <i>{l}</i>
    </div>
  )
}

export function GiftSheet({ open, onClose, to, onSent }: { open: boolean; onClose: () => void; to: Profile; onSent?: () => void }) {
  const me = app.use((s) => s.me)
  const [pick, setPick] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [fly, setFly] = useState<string | null>(null)
  const bal = me?.points ?? 0
  const g = GIFTS.find((x) => x.id === pick)

  const send = async () => {
    if (!g) return
    setBusy(true)
    const { data, error } = await sb.rpc('zt_send_gift', { p_to: to.id, p_gift: g.id, p_note: note.trim().slice(0, 80) })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    if (!data.ok) return toast(data.reason, '🤔')
    setFly(g.emoji)
    sfx('sparkle')
    confetti({ count: 40, style: 'hearts' })
    sendToUserLive(to.id, 'gift', { gift: g.id, emoji: g.emoji, giftName: g.name, note: note.trim().slice(0, 80) })
    refreshMe()
    onSent?.()
    setTimeout(() => {
      setFly(null)
      setPick(null)
      setNote('')
      onClose()
      toast(`Sent ${g.emoji} to ${to.display_name}`, '🎁')
    }, 1100)
  }

  return (
    <Sheet open={open} onClose={onClose} title={`Send ${to.display_name} a gift`}>
      <div className="row between" style={{ marginBottom: 10 }}>
        <span className="sub">Your balance</span>
        <b className="points"><Ico e="✨" /> {bal.toLocaleString()}</b>
      </div>
      <div className="giftgrid">
        {GIFTS.map((x) => (
          <motion.button key={x.id} className={'giftcell' + (pick === x.id ? ' on' : '') + (x.cost > bal ? ' poor' : '')} onClick={() => setPick(x.id)} whileTap={{ scale: 0.9 }} disabled={x.cost > bal}>
            <span className="ge">{x.emoji}</span>
            <span className="tiny">{x.name}</span>
            <b className="tiny"><Ico e="✨" /> {x.cost}</b>
          </motion.button>
        ))}
      </div>
      <input className="in" placeholder="Add a note (optional)" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} style={{ marginTop: 12 }} />
      <button className="btn primary block" style={{ marginTop: 10 }} disabled={!g || busy} onClick={send}>
        {g ? <>Send {g.emoji} for <Ico e="✨" /> {g.cost}</> : 'Pick a gift'}
      </button>
      <div className="tiny sub center" style={{ marginTop: 8 }}>Earn aura by hanging out, working out, studying, side quests and streaks.</div>
      <AnimatePresence>
        {fly && (
          <motion.div className="giftfly" initial={{ y: 0, scale: 0.6, opacity: 1, rotate: 0 }} animate={{ y: -420, scale: 3, opacity: 0, rotate: 25 }} transition={{ duration: 1.1, ease: 'easeOut' }}>
            {fly}
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}
