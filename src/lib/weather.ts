// Weather for the Bot Room (the window and the TV's weather channel). Uses Open-Meteo: free, no key, no account.
// Your location is only used if you tap "Use my location". It's rounded to about 1 km, kept on this device,
// and sent straight to Open-Meteo to get the forecast. ZeeT's servers never see it.
export type Weather = {
  at: number
  temp: number // °C
  code: number // WMO weather code
  cloud: number // 0-100 %
  wind: number // km/h
  day: boolean
  hi: number
  lo: number
  days: { date: string; code: number; hi: number; lo: number }[]
  local: boolean // from your location (not a guess)
}
const LOC = 'zeet:wx-loc'
const CACHE = 'zeet:wx'
type Loc = { lat: number; lon: number }

export const hasLocation = () => !!localStorage.getItem(LOC)
export function forgetLocation() { localStorage.removeItem(LOC); localStorage.removeItem(CACHE) }
const loc = (): Loc | null => { try { return JSON.parse(localStorage.getItem(LOC) || 'null') } catch { return null } }

/** asks the phone for its location (only when you tap the button) */
export function askLocation(): Promise<boolean> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(false)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        localStorage.setItem(LOC, JSON.stringify({ lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 }))
        localStorage.removeItem(CACHE)
        res(true)
      },
      () => res(false),
      { maximumAge: 3600e3, timeout: 15000 },
    )
  })
}

let inflight: Promise<Weather | null> | null = null
/** the latest weather (cached for 30 minutes). null when you haven't shared a location */
export function getWeather(): Promise<Weather | null> {
  const L = loc()
  if (!L) return Promise.resolve(null)
  try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null') as Weather | null; if (c && Date.now() - c.at < 30 * 60e3) return Promise.resolve(c) } catch { /* refetch */ }
  if (inflight) return inflight
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${L.lat}&longitude=${L.lon}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`
  inflight = fetch(u).then((r) => r.json()).then((j) => {
    const w: Weather = {
      at: Date.now(), temp: j.current.temperature_2m, code: j.current.weather_code, cloud: j.current.cloud_cover, wind: j.current.wind_speed_10m, day: !!j.current.is_day,
      hi: j.daily.temperature_2m_max[0], lo: j.daily.temperature_2m_min[0], local: true,
      days: j.daily.time.map((d: string, i: number) => ({ date: d, code: j.daily.weather_code[i], hi: j.daily.temperature_2m_max[i], lo: j.daily.temperature_2m_min[i] })),
    }
    localStorage.setItem(CACHE, JSON.stringify(w))
    return w
  }).catch(() => null).finally(() => { inflight = null })
  return inflight
}

export type Sky = 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm'
export const skyOf = (code: number): Sky =>
  code <= 1 ? 'clear' : code === 2 ? 'partly' : code === 3 ? 'cloudy' : code < 50 ? 'fog' : code >= 95 ? 'storm' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : 'rain'
export const SKY_WORDS: Record<Sky, string> = { clear: 'Clear', partly: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Foggy', rain: 'Rain', snow: 'Snow', storm: 'Storms' }
/** °F for US phones, °C everywhere else */
export const useF = () => /^en-US/.test(navigator.language) || /America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indiana)/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)
export const deg = (c: number) => (useF() ? Math.round(c * 9 / 5 + 32) + '°F' : Math.round(c) + '°C')
