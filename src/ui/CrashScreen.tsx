import { Component, type ReactNode } from 'react'
import { reportCrash } from '../lib/crash'

/** if a screen breaks, show a way back instead of a blank page (and tell the team) */
export class CrashScreen extends Component<{ children: ReactNode }, { broke: boolean }> {
  state = { broke: false }
  static getDerivedStateFromError() { return { broke: true } }
  componentDidCatch(e: Error) { reportCrash(e, 'screen') }
  render() {
    if (!this.state.broke) return this.props.children
    return (
      <div className="center fullpage" style={{ padding: 20 }}>
        <div className="card col" style={{ maxWidth: 400, gap: 12, textAlign: 'center' }}>
          <h2 style={{ margin: 0 }}>We're cooked</h2>
          <div className="sub">ZeeT hit a bug on this screen. The team got a report, no need to send one. Your chats are safe.</div>
          <button className="btn primary" onClick={() => location.reload()}>Reload ZeeT</button>
        </div>
      </div>
    )
  }
}
