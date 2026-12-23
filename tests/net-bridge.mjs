// ZeeT Net bridge test: this script plays a far-away gang member (B) who only has internet, no Bluetooth.
//   node tests/net-bridge.mjs setup <codeForB> <stateFile>      -> B redeems with its own X25519 key
//   node tests/net-bridge.mjs read  <stateFile> <aId> <aPub>    -> download from the bridge, unlock anything for B
//   node tests/net-bridge.mjs send  <stateFile> <aId> <aPub> <text>
import crypto from 'node:crypto'
import fs from 'node:fs'
const URL_ = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/'
const KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU'
const rpc = async (fn, body) => { const r = await fetch(URL_ + fn, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); if (!r.ok) throw new Error(t); return JSON.parse(t) }
const hmac = (k, ...parts) => { const h = crypto.createHmac('sha256', k); parts.forEach((p) => h.update(p)); return h.digest() }
const [mode, file, ...rest] = process.argv.slice(2)
if (mode === 'setup') {
  const code = file, out = rest[0]
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519')
  const pub = publicKey.export({ format: 'jwk' }).x
  const r = await rpc('zt_net_redeem', { p_code: code, p_pub: pub })
  fs.writeFileSync(out, JSON.stringify({ id: r.me.id, relay: r.relay, priv: privateKey.export({ format: 'jwk' }) }))
  console.log('B set up as', r.me.name, 'pub', pub)
  process.exit(0)
}
const st = JSON.parse(fs.readFileSync(file, 'utf8'))
const [aId, aPub] = rest
const secret = crypto.diffieHellman({ privateKey: crypto.createPrivateKey({ key: st.priv, format: 'jwk' }), publicKey: crypto.createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: aPub }, format: 'jwk' }) })
const pair = hmac(hmac(Buffer.from('zeetnet-v1'), secret), Buffer.from([aId, st.id].sort().join('|')), Buffer.from([1]))
const tagKey = hmac(pair, Buffer.from('tag')), encKey = hmac(pair, Buffer.from('enc'))
const tag = (type, id) => hmac(tagKey, Buffer.from([type]), id).subarray(0, 4)
if (mode === 'read') {
  const rows = await rpc('zt_net_down', { p_key: st.relay, p_after: null })
  console.log('packets on the bridge:', rows.length)
  for (const r of rows) {
    const b = Buffer.from(r.pkt, 'base64url')
    if (b[0] !== 0x5a || b[2] !== 2) continue
    const id = b.subarray(5, 21), body = b.subarray(21)
    if (!tag(2, id).equals(body.subarray(0, 4))) continue
    const iv = body.subarray(4, 16), ct = body.subarray(16, body.length - 16), t = body.subarray(body.length - 16)
    const d = crypto.createDecipheriv('aes-256-gcm', encKey, iv); d.setAAD(id); d.setAuthTag(t)
    const j = JSON.parse(Buffer.concat([d.update(ct), d.final()]).toString())
    console.log('FOR B, unlocked:', JSON.stringify(j))
  }
} else if (mode === 'send') {
  const text = rest[2]
  const id = crypto.randomBytes(16), iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', encKey, iv); c.setAAD(id)
  const ct = Buffer.concat([c.update(JSON.stringify({ f: st.id, t: text, a: Date.now() })), c.final(), c.getAuthTag()])
  const pkt = Buffer.concat([Buffer.from([0x5a, 1, 2, 6, 0]), id, tag(2, id), iv, ct])
  console.log('uploaded:', await rpc('zt_net_up', { p_key: st.relay, p_ids: [id.toString('base64url')], p_pkts: [pkt.toString('base64url')] }))
}
