// Three currencies:
//   Aura          everyday earning (rooms, chat, streaks, daily rewards). Spent in the Swag shop, gifts, cards, your bot.
//   ZeeT Points   earned from levelling up (10 x the level you reach) and from every badge (20). Legendary and mythic drip costs ZP.
//   ZeeTCoin      the ZSX money. Stocks, dividends, opening a company. Swap aura for it (10 aura = 1 ZC, one way), or earn it on level up.
import { sb } from './supabase'

export type Cur = 'aura' | 'zp' | 'zc'
export const CUR: Record<Cur, { name: string; short: string; emoji: string; earn: string; spend: string }> = {
  aura: { name: 'Aura', short: 'aura', emoji: '✨', earn: 'Hanging out in rooms, chatting, streaks, daily rewards and quests', spend: 'Swag shop drip (common to epic), gifts, scratch cards and your bot' },
  zp: { name: 'ZeeT Points', short: 'ZP', emoji: '⚡', earn: 'Levelling up (10 ZP times the level you hit) and every badge you get (20 ZP)', spend: 'Legendary and mythic drip in the Swag shop' },
  zc: { name: 'ZeeTCoin', short: 'ZC', emoji: '🪙', earn: 'Levelling up (5 ZC times the level), dividends from ZSX stocks, or swap aura for it', spend: 'Stocks on the ZSX and opening your own company' },
}
/** what you get for reaching level l (the server pays it, this is for the toast) */
export const levelReward = (l: number) => ({ aura: 50 * l, zp: 10 * l, zc: 5 * l })
export const ZC_RATE = 10
export const ZC_DAY_CAP = 5000
export const fmtZc = (n: number) => (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })
export async function buyZc(aura: number) {
  const { data, error } = await sb.rpc('zt_buy_zc', { p_aura: aura })
  if (error) throw error
  return data as { zc: number; left_today: number }
}
