// ZeeT Net card on the Gang tab. ZeeT Net itself lives in the Android app (Bluetooth needs real app code,
// browsers and iPhones can't do it), so here we only explain it and hand the phone a one-time setup code.
import { useEffect, useState } from 'react'
import { BluetoothSearching } from 'lucide-react'
import { sb } from '../lib/supabase'
import { toast } from '../lib/app'
import { Ico } from './icons'
import { GetAndroidApp, inAndroidApp } from './GetApp'

// the Android app (v1.1.0+) opens ZeeT with ?net=1; remember it, so ZeeT Net shows up on this phone
if (new URLSearchParams(location.search).get('net') === '1') localStorage.setItem('zeet:net-app', '1')
export const hasNetApp = () => localStorage.getItem('zeet:net-app') === '1'
// the Android app (v1.2.0+) adds ?bg=1: it can keep the Gang map fresh while ZeeT is closed
if (new URLSearchParams(location.search).get('bg') === '1') localStorage.setItem('zeet:bg-app', '1')
export const hasBgApp = () => localStorage.getItem('zeet:bg-app') === '1'
const isAndroid = /Android/i.test(navigator.userAgent)

export function ZeetNetCard() {
  const [n, setN] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { sb.rpc('zt_net_gang_count').then(({ data }) => setN(typeof data === 'number' ? data : 0)) }, [])
  const open = async () => {
    setBusy(true)
    const { data, error } = await sb.rpc('zt_net_handoff')
    setBusy(false)
    if (error || !data) return toast("Couldn't open ZeeT Net, try again", '⚠️')
    location.href = `intent://open?c=${data}#Intent;scheme=zeetnet;package=com.cak3d.zeet;end`
  }
  return (
    <div className="card col zeetnet" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 10 }}>
        <span className="gang-opt-ico"><Ico i={BluetoothSearching} size={24} /></span>
        <div className="grow">
          <b>ZeeT Net</b> <span className="chip tiny zeetnet-tag">Android only</span>
          <div className="sub small">Text your gang over Bluetooth when they're close. No cell data or Wi-Fi needed. Out of range? Your message hops phone to phone through other ZeeT users to reach them, locked the whole way so nobody else can read it.</div>
        </div>
      </div>
      {isAndroid && hasNetApp() ? (
        <>
          <button className="btn primary" disabled={busy} onClick={open}><Ico i={BluetoothSearching} /> {busy ? 'Opening…' : 'Open ZeeT Net'}</button>
          {n !== null && <div className="tiny sub">{n === 0 ? 'Nobody in your gang has ZeeT Net yet. Put them on.' : `${n} of your gang ${n === 1 ? 'has' : 'have'} ZeeT Net set up.`} Only your gang can see you're near or read your messages.</div>}
        </>
      ) : isAndroid ? (
        <GetAndroidApp why="ZeeT Net needs the ZeeT Android app. ZeeT in Chrome or added to your home screen can't use Bluetooth." update={inAndroidApp()} />
      ) : (
        <div className="zeetnet-note small">
          <b>Only for Android users.</b> It needs the ZeeT Android app, so it doesn't work on iPhone or in a browser. You can still chat with Android friends the normal way.
        </div>
      )}
    </div>
  )
}
