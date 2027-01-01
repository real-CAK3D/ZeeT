// "Download my data": everything ZeeT keeps about me, in one JSON file.
// Server rows come through normal RLS (only what I can already see); DMs come from this device.
import { sb } from './supabase'
import { db } from './db'
import { app } from './app'
import { settings } from './settings'

async function rows(table: string, build: (q: any) => any, cols = '*') {
  const { data, error } = await build(sb.from(table).select(cols))
  return error ? { error: error.message } : data
}

export async function exportMyData(includeMessages: boolean) {
  const uid = app.get().userId
  const [profile, friends, blocks, roomMembers, groupMembers, owned, badges, daily, attendance, gifts, tickets, stickers, pushDevices, rsvps, posts, modNote, care, company, holdings, stockTrades] = await Promise.all([
    rows('zt_profiles', (q) => q.eq('id', uid).maybeSingle()),
    rows('zt_friends', (q) => q.or(`from_id.eq.${uid},to_id.eq.${uid}`)),
    rows('zt_blocks', (q) => q.eq('user_id', uid)),
    rows('zt_room_members', (q) => q.eq('user_id', uid)),
    rows('zt_group_members', (q) => q.eq('user_id', uid)),
    rows('zt_owned', (q) => q.eq('user_id', uid)),
    rows('zt_user_badges', (q) => q.eq('user_id', uid)),
    rows('zt_daily', (q) => q.eq('user_id', uid).order('day')),
    rows('zt_attendance', (q) => q.eq('user_id', uid).order('day')),
    rows('zt_gifts', (q) => q.or(`from_id.eq.${uid},to_id.eq.${uid}`)),
    rows('zt_tickets', (q) => q.eq('opener_id', uid)),
    rows('zt_stickers', (q) => q.eq('owner_id', uid)),
    rows('zt_push_subs', (q) => q.eq('user_id', uid), 'created_at,dms,calls,events'),
    rows('zt_rsvps', (q) => q.eq('user_id', uid)),
    rows('zt_board_posts', (q) => q.eq('author_id', uid)),
    rows('zt_mod_reasons', (q) => q.eq('user_id', uid)),
    rows('zt_bot_care', (q) => q.eq('owner_id', uid).order('day')),
    rows('zt_companies', (q) => q.eq('owner_id', uid)),
    rows('zt_holdings', (q) => q.eq('user_id', uid)),
    rows('zt_stock_trades', (q) => q.eq('user_id', uid).order('at'))
  ])
  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    app: 'ZeeT',
    note: 'Your ZeeT data. Direct messages live on your devices (and, locked, in your chat backup if it is on), so the ones included here come from this device.',
    profile,
    friends,
    blocked: blocks,
    rooms: roomMembers,
    groups: groupMembers,
    flair_owned: owned,
    badges,
    daily_stats: daily,
    room_time: attendance,
    gifts,
    support_tickets: tickets,
    stickers,
    push_devices: pushDevices,
    event_rsvps: rsvps,
    board_posts: posts,
    restrictions: modNote,
    bot_care: care,
    stonks_company: company,
    stonks_shares: holdings,
    stonks_trades: stockTrades,
    chat_backup: await rows('zt_backups', (q) => q.maybeSingle(), 'created_at,updated_at,bytes'),
    settings_on_this_device: settings.get()
  }
  if (includeMessages) {
    const msgs = await db.msgs.toArray()
    out.messages_on_this_device = msgs.map(({ data, ...m }) => ({ ...m, attachment: data ? (data.length > 200 ? `[${m.kind}, ${Math.round(data.length / 1024)} KB]` : data) : undefined }))
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `zeet-my-data-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return blob.size
}
