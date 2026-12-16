// Made-up staff data for the layout checks, served inside the test browser only. Nothing here reaches the server:
// every admin read is answered from this file and every write is swallowed.
const now = Date.now(), ago = (m) => new Date(now - m * 60e3).toISOString(), day = (n) => new Date(now - n * 864e5).toISOString().slice(0, 10)
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LONG = 'My screen goes black every time I join a voice room from the gang map and then the app closes itself, it happened three times today on my phone'
export async function fakeStaff(page, me) {
  const ppl = ['Maximilian Nightshade', 'xX_DarkLord_Xx the Third', 'Jo', 'Professor Butterfly Wings'].map((n, i) => ({
    ...me, id: uid(i + 1), display_name: n, handle: ['maximilian_nightshade1', 'darklordofthenorth_99', 'jo', 'butterflywings_official'][i], has_login: true, last_seen: ago(i * 700), created_at: ago(9000 * i),
    roles: [['admin', 'streamer', 'developer', 'verified'], ['mod', 'vip'], ['member'], ['support', 'beta', 'tester']][i],
    timeout_until: i === 1 ? new Date(now + 36e5).toISOString() : null
  }))
  const tickets = ['bug', 'report', 'appeal', 'help'].map((kind, i) => ({
    id: 1240 + i, kind, subject: i ? ['', 'Harassment: xX_DarkLord_Xx the Third', 'Appeal', LONG][i] : 'Bug on Gang map: ' + LONG.slice(0, 90), status: ['open', 'claimed', 'open', 'resolved'][i], tier: [60, 90, 100, 60][i],
    opener_id: ppl[0].id, opener_name: ppl[0].display_name, target_id: kind === 'report' ? ppl[1].id : null, target_name: kind === 'report' ? ppl[1].display_name : null, assignee_id: i === 1 ? me.id : null,
    evidence: kind === 'report' ? { messages: [1, 2, 3].map((k) => ({ from: k === 2 ? 'me' : 'them', text: LONG, ts: now - k * 1e5 })) } : kind === 'bug' ? { bug: { version: '0.52.0', screen: 'Gang map', device: 'Samsung Galaxy Z Fold, Android 17, Chrome 157', size: '884x1104', online: true, errors: ["TypeError: Cannot read properties of undefined (reading 'getBoundingClientRect')"] } } : null,
    created_at: ago(5000), updated_at: ago(i * 300)
  }))
  const rows = {
    zt_tickets: tickets,
    zt_ticket_msgs: [[ppl[0], false], [me, true], [me, false]].map(([p, internal], i) => ({ id: i + 1, ticket_id: 1240, author_id: p.id, author_name: p.display_name, body: LONG, internal, system: false, created_at: ago(400 - i) })),
    zt_scratch_cards: [['match3', 'Match 3X'], ['treasure', 'Treasure Hunt']].map(([id, name], i) => ({ id, name, price: 25000, lotto_share: 5, active: true, sort: i, prizes: [500, 5000, 25000, 250000, 1000000].map((amount, k) => ({ amount, chance: 20 / (k + 1) })) })),
    zt_lotto: [{ id: 1, jackpot: 12400500, seed: 1000000, grow_per_user: 25000, odds: 250000, daily_limit: 25, max_lotto_per_day: 10 }], zt_scratch_tickets: [{ price: 25000, prize: 5000, lotto: 0 }],
    zt_role_members: [], zt_mod_reasons: [{ reason: 'Kept spamming invite links in five rooms after two warnings', by_name: ppl[0].display_name, at: ago(90) }],
    zt_transcripts: [0, 1, 2].map((n) => ({ day: day(n), msg_count: 12840 - n * 900, built_at: ago(200 + n * 1440) })),
    zt_staff_audit: ['transcript.search', 'badge.give', 'ticket.escalate', 'config.save'].map((action, i) => ({ id: i, at: ago(i * 90), actor_name: ppl[i].display_name, action, detail: { user: ppl[1].handle, badge: 'founding-crew', reason: LONG, from: day(3) } })),
    zt_admin_services: [['ZeeT Bot (Discord status)', 'Community and presence', 30], ['Cloudflare Realtime TURN relay', 'Calls', 9], ['Supabase', 'Database, sign in and storage', -4]].map(([name, category, d], i) => ({ id: uid(50 + i), name, category, site_url: 'https://example.com', dashboard_url: 'https://example.com', login_hint: 'Signed in with the owner account on the home computer', key_label: 'Publishable key', key_value: 'sample_not_a_real_key_' + 'x'.repeat(60), secret_value: 'sample-not-a-secret-value', renews_on: new Date(now + d * 864e5).toISOString().slice(0, 10), cost: 'Free up to 1,000 GB a month', notes: LONG, sort: i }))
  }
  const rpcs = {
    zt_admin_stats: { users: 12840, with_login: 11320, new_1d: 148, new_7d: 1290, active_1d: 4210, active_7d: 9833, call_min_1d: 18320, call_min_7d: 120400, call_min_all: 1893000, rooms: 2210, groups: 341, friendships: 40210, messages: 1203400, mail_waiting: 1204, posts: 8812, points_live: 2203100, points_earned: 9120400, items_owned: 30211, points_on_flair: 4120300, gifts: 1822, reports: 41, zeet_db_bytes: 312e6, db_bytes: 431e6, media_bytes: 812e6, media_files: 10422, daily: Array.from({ length: 14 }, (_, i) => ({ day: day(13 - i), callers: 900 + i * 40, minutes: 12000 + i * 830, signups: 80 + i })), top_items: [{ item_id: 'frame-galaxy-butterfly-animated', n: 1204 }, { item_id: 'confetti', n: 900 }] },
    zt_admin_relay: { month: 481e9, cap: 900e9, free: 1000e9, alerted: 50, day_cap: 2e9, over_today: 12, users_today: 340, daily: Array.from({ length: 14 }, (_, i) => ({ day: day(13 - i), bytes: (10 + i) * 1e9 })), prev: [0, 1, 2].map((n) => ({ month: day(n * 30), bytes: 480e9 })) },
    zt_crash_list: [0, 1].map((i) => ({ sig: 's' + i, message: "TypeError: Cannot read properties of undefined (reading 'getBoundingClientRect')", stack: ('at GangMap (https://zeetchat.vercel.app/assets/GangMap-Bx81kQ.js:1:22840)\n').repeat(6), place: 'Gang map', version: '0.52.0', device: 'Android 17 · Chrome 157', hits: 1204, people: 340, fixed: !!i, first_at: ago(9000), last_at: ago(5) })),
    zt_link_queue: ['instagram', 'snapchat', 'tiktok'].map((platform, i) => ({ user_id: ppl[i].id, who: ppl[i].display_name, handle: ppl[i].handle, platform, name: 'butterflywings_official_page', code: 'zeet-8F2K9Q', at: ago(40) })),
    zt_ocmd_list: ['pending', 'approved', 'rejected', 'retired'].map((status, i) => ({ id: i, name: 'longcommandname' + i, kind: i % 2 ? 'counter' : 'reply', template: '{user} just hit the griddy on {target} for the {count}th time, somebody stop them before it gets worse', about: 'Counts how many times somebody hit the griddy in this room', status, preset: i === 1, uses: 1240, by: ppl[i].display_name, at: ago(3000) })),
    zt_search_chat: [0, 1, 2].map((i) => ({ id: i, at: ago(i * 10), channel: 'room', place_name: 'Late night study hangout and chill', from_name: ppl[i].display_name, to_name: i ? ppl[0].display_name : null, kind: 'text', body: LONG })),
    zt_run_badge_rules: 12, zt_get_transcript: '# sample'
  }
  await page.route('**/rest/v1/**', (route) => {
    const q = route.request(), u = new URL(q.url()), name = u.pathname.split('/').pop(), one = /pgrst\.object/.test(q.headers().accept || '')
    const ok = (d) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(d) })
    if (q.method() === 'OPTIONS') return route.continue()
    if (u.pathname.includes('/rpc/')) {
      if (name in rpcs) return ok(rpcs[name])
      return /^zt_(admin|save|delete|give|swap|app_moderate|ticket|crash|ocmd|link_decide|scratch_save|lotto_save|set_shop|build|idea|open_ticket|vibe_mod|flag|cmd_board)/.test(name) ? ok(null) : route.continue()
    }
    if (q.method() !== 'GET' && q.method() !== 'HEAD') return ok([])
    if (name === 'zt_profiles') {
      const id = (u.searchParams.get('id') || '').replace('eq.', ''), hit = ppl.find((p) => p.id === id)
      if (hit) return ok(one ? hit : [hit])
      if (/last_seen/.test(u.searchParams.get('order') || '') || u.searchParams.has('is_test') || u.searchParams.has('or')) return ok(ppl)
      return route.continue()
    }
    if (name in rows) return ok(one ? rows[name][0] : rows[name])
    route.continue()
  })
}
