// Two-level tabs: a few big groups on top, then that group's sections underneath.
// Nothing scrolls sideways, so you can always see every choice.
import { motion } from 'motion/react'
import { iconize } from './icons'

export type TabGroup<T extends string> = { id: string; label: string; items: [T, string][] }

export function SectionTabs<T extends string>({ groups, value, onChange }: { groups: TabGroup<T>[]; value: T; onChange: (v: T) => void }) {
  const shown = groups.filter((g) => g.items.length)
  const cur = shown.find((g) => g.items.some(([id]) => id === value)) || shown[0]
  if (!cur) return null
  return (
    <div className="sectabs">
      <div className="sectabs-top" role="tablist" aria-label="Sections">
        {shown.map((g) => (
          <button key={g.id} role="tab" aria-selected={g === cur} className={'sectab' + (g === cur ? ' on' : '')} onClick={() => g !== cur && onChange(g.items[0][0])}>
            {g === cur && <motion.span layoutId={'sectab-' + groups.map((x) => x.id).join('')} className="sectab-bg" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="sectab-l">{iconize(g.label)}</span>
          </button>
        ))}
      </div>
      {cur.items.length > 1 && (
        <motion.div key={cur.id} className="sectabs-sub" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          {cur.items.map(([id, l]) => (
            <button key={id} className={'chip' + (value === id ? ' on' : '')} onClick={() => onChange(id)}>
              {iconize(l)}
            </button>
          ))}
        </motion.div>
      )}
    </div>
  )
}
