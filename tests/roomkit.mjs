// Shared by the Bot Room tests: wait for the SQL handshake, then buy and place a full room.
import { existsSync } from 'node:fs'
export const waitGo = async (f) => { for (let i = 0; i < 1200 && !existsSync(f); i++) await new Promise((r) => setTimeout(r, 1000)) }
/** reload the profile + bot after SQL changed them */
export const refresh = (P) => P.evaluate(async () => { const { app } = await import('/src/lib/app.ts'); const { sb } = await import('/src/lib/supabase.ts'); const { myBot } = await import('/src/lib/commands.ts'); const { data } = await sb.from('zt_profiles').select('*').eq('id', app.get().userId).single(); app.set({ me: data }); await myBot(true) })
// the room ZeeT Bot used to have (v0.24-0.26), plus the game console
export const FUN_ROOM = [
  ['door', 3.5, -6, 0], ['window', -6, -1, 3], ['desk', -2.4, -5.35, 0], ['chair', -2.4, -4.2, 0], ['tv', 5.5, 1.5, 1], ['coffee_table', 2.6, 1.5, 1],
  ['game_console', 2.6, 1.75, 1], ['couch', 0, 1.5, 3], ['rug', 2.6, 1.5, 1], ['plant', -5.3, -5.3, 0], ['lamp', -0.2, 3.6, 0],
  ['bookshelf', 5.4, -3.6, 1], ['speaker', 5.4, -5.3, 1], ['poster', 0.4, -6, 0], ['beanbag', -4.3, 4.2, 0], ['coffee_maker', -5.4, 2.4, 3],
  ['fish_tank', -1.6, 5.4, 2], ['arcade', 1.6, 5.4, 2], ['wall_clock', -2.4, -6, 0], ['string_lights', 6, -0.5, 1], ['guitar', 1.6, -5.5, 0], ['record_player', -3.3, 5.5, 2],
]
/** buys what's missing (needs aura) and saves the room; returns problems */
export const furnish = (P, items = FUN_ROOM) => P.evaluate(async (items) => {
  const { sb } = await import('/src/lib/supabase.ts')
  const { CATALOG } = await import('/src/ui/botroom/scene.ts')
  const bad = []
  const { data: shop } = await sb.rpc('zt_bot_room_shop')
  for (const [type] of items) { const s = shop.find((x) => x.type === type); if (s && !s.owned && !bad.includes(type)) { const r = await sb.rpc('zt_bot_room_buy_item', { p_type: type }); if (!r.data?.ok) bad.push(type + ':' + (r.data?.reason || r.error?.message)); s.owned = true } }
  const L = items.map(([type, x, z, rot], i) => ({ id: type + i, type, x, z, rot, color: CATALOG.find((c) => c.type === type).color }))
  const r = await sb.rpc('zt_bot_room_save', { p_layout: { wall: '#2a2350', floor: '#7a5538', accent: '#8b5cf6', items: L } })
  if (!r.data?.ok) bad.push('save:' + (r.data?.reason || r.error?.message))
  return bad
}, items)
