-- Slot in the creators' keys vault for the call relay (TURN). The edge function zt-turn reads it.
insert into public.zt_admin_services (name, category, site_url, dashboard_url, login_hint, key_label, cost, notes, sort)
select 'Cloudflare TURN (call relay)', 'Calls', 'https://developers.cloudflare.com/realtime/turn/', 'https://dash.cloudflare.com/?to=/:account/calls',
  'Cloudflare account', 'Key = TURN Key ID, Secret = API token',
  'Free tier', 'Lets video calls and Bot Room voice work on mobile data and between phones on the same Wi-Fi. Cloudflare dashboard > Realtime > TURN Server > Create: paste the Turn Token ID as Key and the API Token as Secret.', 50
where not exists (select 1 from public.zt_admin_services where name ilike 'Cloudflare TURN%');
