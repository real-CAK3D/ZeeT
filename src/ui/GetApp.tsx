// "Get the ZeeT Android app": ZeeT Net, the home screen widgets and the Gang map while closed need the real
// Android app, not ZeeT in Chrome. The app file is served from ZeeT's own site (/zeet.apk), never from GitHub.
import { Download } from 'lucide-react'
import { Ico } from './icons'

export const isAndroid = /Android/i.test(navigator.userAgent)
/** the app (1.4+) opens ZeeT with ?w=2: it has every home screen widget */
if (new URLSearchParams(location.search).get('w') === '2') localStorage.setItem('zeet:widget-app', '2')
export const hasWidgetApp = () => localStorage.getItem('zeet:widget-app') === '2'
/** true when ZeeT runs inside the Android app (any version) */
export const inAndroidApp = () => ['zeet:drop-app', 'zeet:widget-app', 'zeet:net-app', 'zeet:bg-app'].some((k) => !!localStorage.getItem(k)) || /source=android/.test(location.search)

export const APK_VERSION = '1.4.0'

export function GetAndroidApp({ why, update }: { why?: string; update?: boolean }) {
  return (
    <div className="getapp">
      {why && <div className="small">{why}</div>}
      <a className="btn primary getapp-btn" href="/zeet.apk" download={`ZeeT-${APK_VERSION}.apk`}>
        <Ico i={Download} /> {update ? 'Update the ZeeT app' : 'Get the ZeeT app'} <span className="tiny">v{APK_VERSION}</span>
      </a>
      <ol className="tiny sub getapp-steps">
        <li>Tap the button and open the download when it finishes.</li>
        <li>If Android asks, allow installs from your browser for this one app.</li>
        <li>Open ZeeT from your home screen. If it asks, sign in again.</li>
      </ol>
    </div>
  )
}
