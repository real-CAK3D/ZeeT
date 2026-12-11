// /zts: help with ZeeTScript right from the chat box.
//   /zts               open the docs        /zts docs <topic>   open the docs at a page
//   /zts studio        open your Studio     /zts templates      list the templates
//   /zts import <name> copy a template into your Studio drafts
//   /zts run <script>  try a bit of ZTS (only you see it, nothing is saved)
import type { GameCard, SlashCtx } from '../commands'
import { run, BLOCKS } from './engine'
import { TEMPLATES, findTemplate } from './templates'
import { studioImport } from './client'
import { app } from '../app'

export const openZtsDocs = (page?: string) => window.dispatchEvent(new CustomEvent('zeet:zts-docs', { detail: { page } }))
export const openStudio = (file?: string) => window.dispatchEvent(new CustomEvent('zeet:zts-studio', { detail: { file } }))

type Say = (card: Omit<GameCard, 'bot'>) => void

export async function ztsCommand(rest: string, ctx: SlashCtx, say: Say) {
  const m = /^(\S*)\s*([\s\S]*)$/.exec(rest.trim())!
  const sub = m[1].toLowerCase()
  const arg = m[2].trim()
  switch (sub) {
    case '':
    case 'help':
    case 'docs':
      openZtsDocs(arg || undefined)
      return
    case 'studio':
    case 'edit':
      openStudio(arg || undefined)
      return
    case 'templates':
    case 'template': {
      const s = TEMPLATES.filter((t) => t.kind === 'script').map((t) => t.id).join(', ')
      const l = TEMPLATES.filter((t) => t.kind === 'look').map((t) => t.id.replace('look-', '')).join(', ')
      say({ title: 'ZTS templates', text: `Script packs: ${s}\nLooks: ${l}\nAdd one: /zts import economy (or /zts import look:neon)`, icon: 'package' })
      return
    }
    case 'import':
    case 'add': {
      const t = findTemplate(arg)
      if (!t) {
        say({ title: 'No template called "' + arg + '"', text: 'See them all with /zts templates', icon: 'package' })
        return
      }
      try {
        const r = await studioImport(t.files)
        say({
          title: t.name + ' added',
          text: `${r.added} file${r.added === 1 ? '' : 's'} added to your Studio drafts${r.skipped.length ? `. Kept your own ${r.skipped.join(', ')}` : ''}. Open /zts studio to test it, then Submit so a creator can check it.`,
          icon: 'package'
        })
        openStudio(t.files[0].path)
      } catch (e) {
        say({ title: "Couldn't add it", text: (e as Error).message, icon: 'alert' })
      }
      return
    }
    case 'run':
    case 'try': {
      if (!arg) {
        say({ title: 'Try ZTS', text: 'Type a script after /zts run, like /zts run {random:yes|no|maybe}', icon: 'play' })
        return
      }
      const me = app.get().me
      const o = run({
        me: { id: me?.id || 'me', name: me?.display_name || 'You', handle: me?.handle },
        bot: { name: 'Test Bot', ownerId: me?.id || 'me' }, room: ctx.roomId ? { id: ctx.roomId, name: 'this room' } : null, roomRank: 4,
        files: [{ path: 'commands/try.zts', body: arg }], people: ctx.people.map((p) => ({ id: p.id, name: p.name, handle: p.handle })),
        memory: new Map(), test: true
      }, 'commands/try.zts')
      const extra = [
        ...o.card.fields.map((f) => `${f.name}: ${f.value}`),
        ...o.buttons.map((b) => `[${b.label}] → buttons/${b.file}.zts`),
        o.menu ? `Menu: ${o.menu.options.join(' / ')}` : '',
        o.poll ? `Poll: ${o.poll.q}` : ''
      ].filter(Boolean)
      say({ title: o.error ? 'Script error' : 'Test run (only you see this)', text: o.error || [o.card.text || '(no text)', ...extra].join('\n'), icon: o.error ? 'bug' : 'play' })
      return
    }
    case 'blocks': {
      const groups = new Map<string, string[]>()
      for (const b of BLOCKS) groups.set(b.group, [...(groups.get(b.group) || []), b.syntax.split(' ')[0]])
      say({ title: 'ZTS blocks', text: [...groups].map(([g, l]) => g + ': ' + l.join(' ')).join('\n') + '\nFull guide: /zts docs', icon: 'braces' })
      return
    }
    default:
      say({ title: 'ZeeTScript', text: 'Try /zts docs, /zts studio, /zts templates, /zts import economy, /zts run {coin}, /zts blocks', icon: 'braces' })
  }
}
