// Today's quote and joke from the zt-daily edge function (cached on this device for the day).
// If it can't be reached, the bots fall back to today's line from the local phrase bank.
import { sb } from '../supabase'
import { todays } from './phrases'

export type Daily = { day: string; quote: string | null; author: string | null; joke: string | null }
const KEY = 'zeet:daily'
const today = () => new Date().toISOString().slice(0, 10)
let cache: Daily | null = (() => { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d?.day === today() ? d : null } catch { return null } })()
let loading: Promise<Daily> | null = null

/** what we have right now (no waiting): the fetched one, or the local bank's line for today */
export function dailyNow(): Daily {
  return cache || { day: today(), quote: todays('saying'), author: null, joke: todays('joke') }
}

export function loadDaily(): Promise<Daily> {
  if (cache?.day === today()) return Promise.resolve(cache)
  return (loading ||= (async () => {
    try {
      const { data, error } = await sb.functions.invoke('zt-daily', { body: {} })
      if (error || !data?.day) throw error
      cache = { day: data.day, quote: data.quote || todays('saying'), author: data.quote ? data.author : null, joke: data.joke || todays('joke') }
      localStorage.setItem(KEY, JSON.stringify(cache))
    } catch { cache = null }
    loading = null
    return dailyNow()
  })())
}
