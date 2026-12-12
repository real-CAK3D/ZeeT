// Test helper (served by Vite in the browser tests): render one command card and read its header.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { GameCardView } from '../src/ui/Slash'
import type { GameCard } from '../src/lib/commands'

export async function cardHead(g: GameCard, from: string, mine: boolean) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  root.render(createElement(GameCardView, { g, from, mine }))
  await new Promise((r) => setTimeout(r, 2500))
  const out = { head: div.querySelector('.gcard-head')?.textContent || '', botTag: !!div.querySelector('.gcard-head .bot-tag') }
  root.unmount(); div.remove()
  return out
}
