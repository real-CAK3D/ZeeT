// The Feed: everyone's public vibes, your gang's vibes, or just yours.
import { useState } from 'react'
import { Globe, Users, User } from 'lucide-react'
import { Vibes, type VibeScope } from '../ui/Vibes'
import { Ico } from '../ui/icons'

export default function Feed() {
  const [scope, setScope] = useState<VibeScope>('everyone')
  return (
    <div className="col feed" style={{ gap: 12 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h1 style={{ margin: 0 }}><Ico e="✨" /> The Feed</h1>
        <div className="seg" role="tablist" aria-label="Whose vibes">
          <button role="tab" aria-selected={scope === 'everyone'} className={scope === 'everyone' ? 'on' : ''} onClick={() => setScope('everyone')}><Ico i={Globe} size={14} /> Everyone</button>
          <button role="tab" aria-selected={scope === 'gang'} className={scope === 'gang' ? 'on' : ''} onClick={() => setScope('gang')}><Ico i={Users} size={14} /> Gang</button>
          <button role="tab" aria-selected={scope === 'mine'} className={scope === 'mine' ? 'on' : ''} onClick={() => setScope('mine')}><Ico i={User} size={14} /> Mine</button>
        </div>
      </div>
      <Vibes key={scope} scope={scope} title={false} audience={scope === 'gang' ? 'gang' : 'public'} />
    </div>
  )
}
