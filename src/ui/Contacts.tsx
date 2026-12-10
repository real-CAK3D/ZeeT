// "Phone contacts" sheet: import from the phone (or a .vcf), see who's on ZeeT, add them to the gang,
// call them on ZeeT (earns aura) or through the phone (doesn't). The list never leaves this device.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Phone, MessageSquareText, UserPlus, Video, Upload, Contact as ContactIcon, Trash2, Search, ShieldCheck } from 'lucide-react'
import { Sheet, Avatar, Toggle, busyClick } from './kit'
import { Ico } from './icons'
import { app, addFriend, toast } from '../lib/app'
import { APP_URL } from '../lib/supabase'
import { callFriend } from '../lib/calls'
import { canPick, pickContacts, parseVcf, saveContacts, loadContacts, forgetContacts, matchContacts, setMyPhone, myPhoneOn, type Contact, type Match } from '../lib/contacts'

export function ContactsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const [list, setList] = useState<Contact[]>([])
  const [matches, setMatches] = useState<Record<string, Match>>({})
  const [q, setQ] = useState('')
  const [findable, setFindable] = useState<boolean | null>(null)
  const [myTel, setMyTel] = useState('')
  const vcf = useRef<HTMLInputElement>(null)

  const refresh = async (l: Contact[]) => {
    setList(l)
    if (!l.length) return setMatches({})
    try {
      setMatches(await matchContacts(l))
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  useEffect(() => {
    if (!open) return
    loadContacts().then(refresh)
    myPhoneOn().then(setFindable, () => setFindable(false))
  }, [open])

  const add = async (got: { name: string; tels: string[] }[]) => {
    if (!got.length) return toast('No numbers found in that', '🤔')
    await refresh(await saveContacts(got))
    toast(`Added ${got.length} contact${got.length > 1 ? 's' : ''}`, '📇')
  }
  const matchOf = (c: Contact) => c.hashes.map((h) => matches[h]).find(Boolean)
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    const l = s ? list.filter((c) => c.name.toLowerCase().includes(s) || c.tels.some((t) => t.includes(s))) : list
    return [...l].sort((a, b) => Number(!!matchOf(b)) - Number(!!matchOf(a)))
  }, [list, q, matches])
  const onZeet = list.filter((c) => matchOf(c)).length
  const invite = `Pull up on ZeeT Chat with me: ${APP_URL}/f/${me.friend_code}`

  return (
    <Sheet open={open} onClose={onClose} title="Phone contacts" portal>
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="row between">
          <b><Ico i={ShieldCheck} /> Let people find me by my number</b>
          <Toggle on={!!findable} onChange={(v) => (v ? document.getElementById('my-tel')?.focus() : setMyPhone(null).then(() => setFindable(false)))} />
        </div>
        <div className="sub small" style={{ margin: '6px 0' }}>
          Your number is scrambled (hashed) on this phone. ZeeT only keeps the scramble, never the number.
        </div>
        {!findable && (
          <div className="row" style={{ gap: 8 }}>
            <input id="my-tel" className="in grow" type="tel" inputMode="tel" autoComplete="tel" placeholder="Your phone number" value={myTel} onChange={(e) => setMyTel(e.target.value)} />
            <button
              className="btn sm primary"
              disabled={myTel.replace(/\D/g, '').length < 7}
              onClick={busyClick(async () => {
                try {
                  await setMyPhone(myTel)
                  setFindable(true)
                  setMyTel('')
                  toast('Your gang can find you by number now', '📇')
                } catch (e) {
                  toast((e as Error).message, '⚠️')
                }
              })}
            >
              Turn on
            </button>
          </div>
        )}
      </div>

      <div className="row wrap" style={{ gap: 8 }}>
        {canPick() && (
          <button className="btn primary" onClick={busyClick(async () => add(await pickContacts().catch(() => [])))}>
            <Ico i={ContactIcon} /> Pick from phone
          </button>
        )}
        <button className="btn" onClick={() => vcf.current?.click()}>
          <Ico i={Upload} /> Import .vcf file
        </button>
        <input
          ref={vcf}
          type="file"
          accept=".vcf,text/vcard,text/x-vcard"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            if (f.size > 5_000_000) return toast('That file is too big (5 MB max)', '⚠️')
            add(parseVcf(await f.text()))
          }}
        />
        {list.length > 0 && (
          <button className="btn sm" aria-label="Forget all contacts" onClick={() => forgetContacts().then(() => refresh([]))}>
            <Ico i={Trash2} /> Forget
          </button>
        )}
      </div>
      {!canPick() && <div className="tiny sub" style={{ marginTop: 6 }}>iPhone: Contacts → pick → Share → save the file, then import it here.</div>}

      {list.length > 0 && (
        <>
          <div className="row" style={{ gap: 8, margin: '12px 0 6px' }}>
            <Ico i={Search} />
            <input className="in grow" placeholder={`Search ${list.length} contacts`} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="tiny sub" style={{ marginBottom: 6 }}>
            {onZeet} on ZeeT · Phone calls don't earn aura, ZeeT calls do
          </div>
        </>
      )}
      {list.length === 0 && <div className="empty">No contacts yet. Pick some from your phone or import a file. They stay on this device.</div>}

      <div className="col" style={{ gap: 6 }}>
        {shown.slice(0, 300).map((c, i) => {
          const m = matchOf(c)
          const friend = m && app.get().friends.find((f) => f.profile.id === m.id && f.status === 'accepted')
          return (
            <div key={c.name + i} className="card row contact-row" style={{ padding: 10, gap: 10 }}>
              {m ? <Avatar emoji={m.avatar} color={m.color} size={38} uid={m.id} /> : <div className="contact-ini">{c.name.slice(0, 1).toUpperCase()}</div>}
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontWeight: 700 }}>{c.name}</div>
                <div className="tiny sub ellipsis">{m ? `On ZeeT · @${m.handle}` : c.tels[0]}</div>
              </div>
              {m && !friend && !m.friend && (
                <button className="iconbtn" aria-label={'Add ' + c.name + ' to your gang'} title="Add to gang" onClick={busyClick(() => addFriend(m.code))}>
                  <Ico i={UserPlus} />
                </button>
              )}
              {friend && (
                <button className="iconbtn" aria-label={'Call ' + c.name + ' on ZeeT'} title="Call on ZeeT (earns aura)" onClick={() => { onClose(); callFriend(friend.profile, false) }}>
                  <Ico i={Video} />
                </button>
              )}
              <a className="iconbtn" href={'tel:' + c.tels[0].replace(/[^\d+]/g, '')} aria-label={'Phone ' + c.name} title="Call with your phone">
                <Ico i={Phone} />
              </a>
              {!m && (
                <a className="iconbtn" href={'sms:' + c.tels[0].replace(/[^\d+]/g, '') + '?&body=' + encodeURIComponent(invite)} aria-label={'Invite ' + c.name} title="Text them an invite">
                  <Ico i={MessageSquareText} />
                </a>
              )}
            </div>
          )
        })}
      </div>
    </Sheet>
  )
}
