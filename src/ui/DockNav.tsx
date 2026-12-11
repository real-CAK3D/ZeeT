import { useEffect, useState } from 'react'
import { openWhatsNew } from './WhatsNew'
import { openZtsDocs } from '../lib/zts/slash'
import { Menu, Bell } from 'lucide-react'
import Dock, { type DockItemData } from '../fx/bits/Dock'
import { go, type Tab } from '../lib/app'
import { settings } from '../lib/settings'
import { config } from '../lib/roles'
import { Sheet } from './kit'
import { Ico } from './icons'
import { help, setHelp } from './Help'
import { openBugReport, openIdea } from './BugReport'
import { inbox, openInbox } from './Inbox'
import { startTour } from './Tour'

type NavItem = { id: Tab; icon: string; label: string; badge?: number }

// React Bits Dock (MIT + Commons Clause, (c) David Haz) as the phone tab bar, with line icons.
// The open page lights up (colour in Settings → Appearance). Five main tabs fit on a phone; the rest
// live under "More" (tap for a sheet, long-press for the Dock's own menu). The help button sits at the
// end: tap for help mode, long-press for "Report a bug" and the tour.
export function DockNav({ main, more, tab }: { main: NavItem[]; more: NavItem[]; tab: Tab }) {
  const [open, setOpen] = useState(false)
  const [w, setW] = useState(() => window.innerWidth)
  const helpOn = help.use((s) => s.on)
  const showHelp = settings.use((s) => s.showHelp) !== false
  const showBug = settings.use((s) => s.showBug) !== false
  const dockColor = settings.use((s) => s.dockColor)
  const tourOn = config.use((c) => c.features.tour)
  useEffect(() => {
    const r = () => setW(window.innerWidth)
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0a84ff'
  const light = dockColor || accent
  const n = main.length + 1 + (showHelp ? 1 : 0)
  const size = Math.max(38, Math.min(50, Math.floor((w - 60) / n) - 10))
  const moreActive = more.some((m) => m.id === tab)
  const unread = inbox.use((x) => x.unread)
  const items: DockItemData[] = [
    ...main.map((t) => ({
      icon: <Ico e={t.icon} />,
      label: t.label,
      active: tab === t.id,
      badge: t.badge || undefined,
      onClick: () => go(t.id),
      className: 'dock-' + t.id + (tab === t.id ? ' on' : '')
    })),
    { separator: true },
    {
      icon: <Ico i={Menu} />,
      label: 'More',
      active: moreActive,
      badge: more.reduce((a, m) => a + (m.badge || 0), 0) + unread || undefined,
      onClick: () => setOpen(true),
      className: 'dock-more' + (moreActive ? ' on' : ''),
      menu: more.map((m) => ({ label: m.label, icon: <Ico e={m.icon} />, checked: tab === m.id, onClick: () => go(m.id) }))
    }
  ]
  if (showHelp)
    items.push({
      icon: <span className="dock-helpface">{helpOn ? <Ico e="✖" /> : '?'}</span>,
      label: helpOn ? 'Leave help mode' : 'Help (hold for more)',
      onClick: () => setHelp(!helpOn),
      className: 'dock-help' + (helpOn ? ' helping' : ''),
      menu: [
        { label: helpOn ? 'Leave help mode' : 'Help mode: tap anything', icon: <Ico e="❓" />, onClick: () => setHelp(!helpOn) },
        ...(showBug ? [{ label: 'Report a bug', icon: <Ico e="🐞" />, onClick: () => (setHelp(false), openBugReport()) }] : []),
        { label: 'Suggest an idea', icon: <Ico e="🐛" />, onClick: () => (setHelp(false), openIdea()) },
        { label: "What's new", icon: <Ico e="🆕" />, onClick: () => (setHelp(false), openWhatsNew()) },
        { label: 'ZTS docs (bot scripts)', icon: <Ico e="📚" />, onClick: () => (setHelp(false), openZtsDocs()) },
        ...(tourOn ? [{ label: 'Take the tour', icon: <Ico e="🧭" />, onClick: () => (setHelp(false), startTour()) }] : [])
      ]
    })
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
          style={{ ['--dock-light' as string]: light }}
        />
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="More" portal>
        <div className="moregrid">
          <button className="morecell" data-help="inbox" onClick={() => { setOpen(false); openInbox() }}>
            <span className="ic"><Ico i={Bell} /></span>
            Inbox
            {!!unread && <span className="badge">{unread}</span>}
          </button>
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
              <span className="ic"><Ico e={m.icon} /></span>
              {m.label}
              {!!m.badge && <span className="badge">{m.badge}</span>}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  )
}
