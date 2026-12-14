// Three currencies:
//   Aura          everyday earning (rooms, chat, streaks, daily rewards). Spent in the Swag shop, gifts, cards, your bot.
//   ZeeT Points   earned from levelling up (10 x the level you reach) and from every badge (20). Legendary and mythic drip costs ZP.
//   ZeeTCoin      the ZSX money. Stocks, dividends, opening a company. Swap aura for it (10 aura = 1 ZC, one way), or earn it on level up.
// Some drip takes a second currency: epic = aura OR ZeeTCoin, legendary = ZP OR ZeeTCoin, mythic = ZP AND ZeeTCoin.
import { sb } from './supabase'

export type Cur = 'aura' | 'zp' | 'zc'
export const CUR: Record<Cur, { name: string; short: string; emoji: string; earn: string; spend: string; earnList: string[]; spendList: string[] }> = {
  aura: {
    name: 'Aura', short: 'aura', emoji: '✨',
    earn: 'Hanging out in rooms, chatting, streaks, daily rewards and quests',
    spend: 'Swag shop drip (common to epic), gifts, scratch cards and your bot',
    earnList: ['Hanging out in rooms (workouts earn the most, studying next)', 'Chatting and your daily streak', 'Daily rewards, the crystal ball and side quests', 'Levelling up (50 aura times the level)', 'Inviting friends who join'],
    spendList: ['Common, rare and epic drip in the Swag shop', 'Gifts, scratch-offs and the Drip market', 'Your bot: its key, oil and room stuff', 'Swapping for ZeeTCoin (10 aura = 1 ZC)'],
  },
  zp: {
    name: 'ZeeT Points', short: 'ZP', emoji: '⚡',
    earn: 'Levelling up (10 ZP times the level you hit) and every badge you get (20 ZP)',
    spend: 'Legendary and mythic drip in the Swag shop',
    earnList: ['Levelling up (10 ZP times the level you hit)', 'Every badge you get (20 ZP)'],
    spendList: ['Legendary drip (or pay in ZeeTCoin instead)', 'Mythic drip (together with ZeeTCoin)'],
  },
  zc: {
    name: 'ZeeTCoin', short: 'ZC', emoji: '🪙',
    earn: 'Levelling up (5 ZC times the level), dividends from ZSX stocks, or swap aura for it',
    spend: 'Stocks on the ZSX, opening your own company, and epic to mythic drip',
    earnList: ['Everyone starts with 250', 'Levelling up (5 ZC times the level)', 'Selling ZSX stocks for more than you paid', 'Daily dividends from ZSX stocks', 'Fees when people trade your company', 'Swapping aura for it'],
    spendList: ['Stocks on the ZSX (2% fee a trade)', 'Opening your own company (500 ZC)', 'Epic drip (instead of aura)', 'Legendary drip (instead of ZP)', 'Mythic drip (together with ZP)'],
  },
}
/** how drip is priced, for the money guide */
export const PRICE_RULES: { tier: string; how: string; cur: Cur[]; join: 'or' | '+' | '' }[] = [
  { tier: 'Common & rare', how: 'Aura', cur: ['aura'], join: '' },
  { tier: 'Epic', how: 'Aura or ZeeTCoin', cur: ['aura', 'zc'], join: 'or' },
  { tier: 'Legendary', how: 'ZeeT Points or ZeeTCoin', cur: ['zp', 'zc'], join: 'or' },
  { tier: 'Mythic', how: 'ZeeT Points and ZeeTCoin together', cur: ['zp', 'zc'], join: '+' },
]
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
