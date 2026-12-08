import { useEffect, useState } from 'react'
import Dock, { type DockItemData } from '../fx/bits/Dock'
import { go, type Tab } from '../lib/app'
import { Sheet } from './kit'

type NavItem = { id: Tab; icon: string; label: string; badge?: number }

// React Bits Dock (MIT + Commons Clause, (c) David Haz) as the phone tab bar, with the demo's look,
// tinted to the theme. Five main tabs fit on a phone; the rest live under "More"
// (tap it for a sheet, or long-press for the Dock's own menu).
export function DockNav({ main, more, tab }: { main: NavItem[]; more: NavItem[]; tab: Tab }) {
  const [open, setOpen] = useState(false)
  const [w, setW] = useState(() => window.innerWidth)
  useEffect(() => {
    const r = () => setW(window.innerWidth)
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0a84ff'
  const n = main.length + 1
  const size = Math.max(40, Math.min(50, Math.floor((w - 60) / n) - 10))
  const face = (icon: string) => <span className="dockemoji" style={{ fontSize: size * 0.56 }}>{icon}</span>
  const moreActive = more.some((m) => m.id === tab)
  const items: DockItemData[] = [
    ...main.map((t) => ({ icon: face(t.icon), label: t.label, active: tab === t.id, badge: t.badge || undefined, onClick: () => go(t.id), className: 'dock-' + t.id })),
    { separator: true },
    {
      icon: face('☰'),
      label: 'More',
      active: moreActive,
      badge: more.reduce((a, m) => a + (m.badge || 0), 0) || undefined,
      onClick: () => setOpen(true),
      className: 'dock-more',
      menu: more.map((m) => ({ label: m.label, icon: m.icon, checked: tab === m.id, onClick: () => go(m.id) }))
    }
  ]
  return (
    <>
      <div className="dockbar" style={{ height: size + 46 }}>
        <Dock
          items={items}
          position="bottom"
          theme="dark"
          baseItemSize={size}
          magnification={Math.round(size * 1.4)}
          distance={200}
          panelHeight={size + 18}
          gap={Math.max(6, Math.round(size / 5))}
          roundness={0.5}
          bounce
          tiles
          showLabels
          showIndicators
          showBadges
          accentColor={accent}
          badgeColor="#ff453a"
        />
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="More">
        <div className="moregrid">
          {more.map((m) => (
            <button
              key={m.id}
              className={'morecell' + (tab === m.id ? ' on' : '')}
              data-help={'nav-' + m.id}
              onClick={() => {
                setOpen(false)
                go(m.id)
              }}
            >
              <span className="ic">{m.icon}</span>
              {m.label}
              {!!m.badge && <span className="badge">{m.badge}</span>}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  )
}
