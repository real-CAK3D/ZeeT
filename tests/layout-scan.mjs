// what counts as a layout problem: text crushed into a skinny column, fields over text, things off the screen. Runs inside the page.
export const scanLayout = (W) => {
    const out = [], vis = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width > 1 && b.height > 1 && c.visibility !== 'hidden' && +c.opacity > 0.1 }
    const label = (e) => (e.innerText || e.placeholder || e.className || '').toString().trim().replace(/\s+/g, ' ').slice(0, 70)
    const root = [...document.querySelectorAll('.sheet, .call, .ringer, .zts-screen, .gmap')].filter(vis).pop() || document.querySelector('main.main') || document.body
    for (const e of root.querySelectorAll('*')) {
      if (!vis(e) || e.closest('svg, canvas, iframe, .human')) continue
      const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim())
      if (own.length) {
        const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect()
        const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.4
        const lines = b.height / lh, n = e.innerText?.trim().length || 0
        if (!e.matches('select, option') && !e.querySelector('select') && ((n > 14 && lines > 3.5 && n / lines < 13) || (lines >= 6 && n / lines < 23))) out.push(`SQUASHED (${Math.round(b.width)}px, ${Math.round(lines)} lines) ${label(e)}`)
        const c = getComputedStyle(e)
        let sc = e.parentElement, scroll = false; while (sc && sc !== root) { if (/auto|scroll|hidden/.test(getComputedStyle(sc).overflowX)) scroll = true; sc = sc.parentElement }
        if (!scroll && c.overflowX === 'visible' && b.right > W + 2 && b.left < W) out.push(`OFF SCREEN ${label(e)}`)
        // a field sitting on top of this text
        for (const f of e.closest('.setrow, .row')?.querySelectorAll('input.in, select.in') || []) { const q = f.getBoundingClientRect(); if (!e.contains(f) && Math.min(q.right, b.right) - Math.max(q.left, b.left) > 4 && Math.min(q.bottom, b.bottom) - Math.max(q.top, b.top) > 4) out.push(`FIELD OVER TEXT ${label(e)}`) }
      }
      if (e.matches('input.in, select.in, textarea.in')) { const b = e.getBoundingClientRect(); if (b.width < (/date|time/.test(e.type) ? 125 : 44)) out.push(`TINY FIELD ${Math.round(b.width)}px ${label(e)}`); if (b.right > W + 2) out.push(`FIELD OFF SCREEN ${label(e)}`) }
    }
    const doc = document.scrollingElement
    if (doc.scrollWidth > W + 2) out.push(`PAGE SCROLLS SIDEWAYS ${doc.scrollWidth}px`)
    return [...new Set(out)]
  }
