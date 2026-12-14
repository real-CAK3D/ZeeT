// Exophase gamer cards: a picture Exophase draws of your trophies/achievements and recent games.
// People paste whatever Exophase gave them (the image link, the HTML code or the forum [IMG] code);
// we keep only the card number and the username, and build the links ourselves, so nothing else can be shown.
export type GamerCard = { src: 'exophase'; id: string; user: string; label?: string }
export const CARD_LABELS = ['PSN', 'Xbox', 'Steam', 'Google Play', 'Nintendo', 'Retro', 'Other']
export const MAX_CARDS = 3

export function parseGamerCard(text: string): GamerCard | null {
  const t = (text || '').trim()
  const card = t.match(/card\.exophase\.com\/\d+\/\d+\/(\d{1,10})\.png/i)
  const user = t.match(/exophase\.com\/user\/([A-Za-z0-9_.-]{1,40})/i)
  if (!card) return null
  return { src: 'exophase', id: card[1], user: user ? user[1] : '' }
}

/** the picture; it changes as you play, so ask for a fresh copy once a day */
export const gamerCardImg = (g: GamerCard) => `https://card.exophase.com/2/0/${g.id}.png?d=${new Date().toISOString().slice(0, 10)}`
export const gamerCardLink = (g: GamerCard) => (g.user ? `https://www.exophase.com/user/${encodeURIComponent(g.user)}/` : 'https://www.exophase.com/')
/** everyone's cards as a list: the new list, or the single card from v0.42 */
export function gamerCards(p: { gamercards?: unknown; gamercard?: unknown }): GamerCard[] {
  const list = Array.isArray(p.gamercards) ? p.gamercards : p.gamercard ? [p.gamercard] : []
  return list.filter(isGamerCard).slice(0, MAX_CARDS)
}
export const isGamerCard = (g: unknown): g is GamerCard => !!g && typeof g === 'object' && (g as GamerCard).src === 'exophase' && /^\d{1,10}$/.test(String((g as GamerCard).id))
