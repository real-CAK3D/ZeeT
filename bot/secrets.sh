#!/usr/bin/env bash
# Run once on the VM, in a terminal. Asks for the Discord bot token (hidden as you type),
# makes ZeeTBot's own database key, and writes .env (only you can read it).
# It prints the key's fingerprint (sha256) for Claude to register; never the key or token.
set -euo pipefail
cd "$(dirname "$0")"
read -rsp 'Paste the ZeeTBot token (from the Developer Portal → Bot), then Enter: ' TOKEN; echo
[ ${#TOKEN} -gt 50 ] || { echo 'That does not look like a bot token.'; exit 1; }
KEY=$(openssl rand -hex 32)
umask 077
cat > .env <<ENV
DISCORD_TOKEN=$TOKEN
GUILD_ID=1008020298551013466
SUPABASE_URL=https://rmshsswlodfvdffnlqdy.supabase.co
SUPABASE_ANON_KEY=sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU
ZEETBOT_KEY=$KEY
ENV
chmod 600 .env
echo "Saved .env. Fingerprint for Claude: $(printf %s "$KEY" | sha256sum | cut -d' ' -f1)"
