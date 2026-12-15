// One-time app settings (safe to re-run): ZeeT Bot can be added to a person's own account (/card anywhere),
// and Linked Roles: Discord can check a ZeeT level, time on ZeeT and Day One before giving a role.
const api = async (method, path, body) => {
  const r = await fetch('https://discord.com/api/v10' + path, { method, headers: { Authorization: 'Bot ' + process.env.DISCORD_TOKEN, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  const t = await r.text()
  console.log(method, path.replace(/\d{17,}/g, 'app'), r.status, r.ok ? '' : t.slice(0, 400))
  return r.ok ? JSON.parse(t) : null
}
const me = await api('GET', '/applications/@me')
await api('PATCH', '/applications/@me', {
  integration_types_config: { ...me.integration_types_config, 0: me.integration_types_config?.['0'] || {}, 1: { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } } },
  role_connections_verification_url: 'https://zeetchat.vercel.app/discord-roles'
})
await api('PUT', `/applications/${me.id}/role-connections/metadata`, [
  { type: 2, key: 'level', name: 'ZeeT level', description: 'ZeeT level is at least this' },
  { type: 5, key: 'since', name: 'Days on ZeeT', description: 'Days since they joined ZeeT (at least)' },
  { type: 7, key: 'dayone', name: 'Day One', description: 'Has the ZeeT Day One badge' }
])
