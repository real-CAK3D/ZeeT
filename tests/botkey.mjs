// Tests that use someone's own bot need its Bot Room key (v0.24+). This prints GIVE_KEY=<uid,uid>:
// answer in SQL (scoped to t_ users), then create G:/ZeeT-work/go-key-<tag>.txt
//   insert into zt_bot_home (owner_id, bought_at) select id, now() from zt_profiles
//   where id = any('{<uids>}'::uuid[]) and handle like 't\_%' on conflict (owner_id) do update set bought_at = now();
import { existsSync, rmSync } from 'node:fs'

export async function giveKeys(users, tag) {
  const go = `G:/ZeeT-work/go-key-${tag}.txt`
  if (existsSync(go)) rmSync(go)
  console.log('GIVE_KEY=' + users.map((u) => u.id).join(','))
  for (let i = 0; i < 1200 && !existsSync(go); i++) await new Promise((r) => setTimeout(r, 1000))
  for (const u of users) await u.page.evaluate(async () => (await import('/src/lib/commands.ts')).myBot(true))
}
