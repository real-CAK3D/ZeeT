-- ZeeTBot (Discord bot on the owner's Oracle VM) keeps game / music / stream status live
-- while the person has ZeeT closed. It only sees people who are in the ZeeT Chat Discord
-- server AND typed that same Discord ID into ZeeT settings.
--
-- The bot never gets a Supabase service key: it calls two narrow functions with its own
-- bot key. Only the key's sha256 hash is stored here; the key itself lives on the VM.

alter table public.zt_profiles add column if not exists presence_at timestamptz;
comment on column public.zt_profiles.presence_at is 'Last time ZeeTBot saw this person online on Discord (keeps the card live with the app closed). Written only by zt_bot_presence.';

create table if not exists public.zt_bot_auth (
  name text primary key,
  key_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.zt_bot_auth enable row level security;
-- no policies: nobody reads this table through the API
revoke all on public.zt_bot_auth from anon, authenticated;

create or replace function public.zt_bot_ok(p_key text)
returns boolean
language sql stable security definer set search_path = public, extensions
as $$
  select p_key is not null and length(p_key) >= 32 and exists (
    select 1 from public.zt_bot_auth
    where name = 'zeetbot' and key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex'))
$$;
revoke all on function public.zt_bot_ok(text) from public, anon, authenticated;

-- Discord IDs that ZeeT people linked (nothing else about them)
create or replace function public.zt_bot_linked(p_key text)
returns setof text
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return query select distinct p.discord_id from public.zt_profiles p
    where p.discord_id ~ '^[0-9]{17,20}$';
end $$;
revoke all on function public.zt_bot_linked(text) from public;
grant execute on function public.zt_bot_linked(text) to anon;

-- p_rows: [{ id, online, game:{title,platform,detail?,at?,app?}|null,
--            streaming:{title,platform,url?}|null, listening:{track,artist,art?,url?}|null }]
-- Same rules as the app's own Discord check: Steam wins, a hand-set game stays 20 minutes,
-- ignored apps never show, a directly linked Spotify wins over Discord's.
create or replace function public.zt_bot_presence(p_key text, p_rows jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  r jsonb; p record; n int := 0;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  g jsonb; s jsonb; l jsonb; ng jsonb; ns jsonb; nl jsonb; online boolean; npa timestamptz;
begin
  if not public.zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'bad rows'; end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    continue when coalesce(r->>'id', '') !~ '^[0-9]{17,20}$';
    online := coalesce((r->>'online')::boolean, false);
    g := case when jsonb_typeof(r->'game') = 'object' and length(coalesce(r->'game'->>'title', '')) between 1 and 128 then r->'game' end;
    s := case when jsonb_typeof(r->'streaming') = 'object' then r->'streaming' end;
    l := case when jsonb_typeof(r->'listening') = 'object' and length(coalesce(r->'listening'->>'track', '')) between 1 and 200 then r->'listening' end;

    for p in select id, game, streaming, listening, presence_at, show_game, show_listening, show_streaming, np_ignore, ghost
             from public.zt_profiles where discord_id = r->>'id' loop
      ng := p.game; ns := p.streaming; nl := p.listening; npa := p.presence_at;

      -- game
      if coalesce(p.show_game, false) then
        if g is not null and (lower(g->>'title') = any (select lower(x) from unnest(p.np_ignore) x)
                              or coalesce(g->>'app', '') = any (p.np_ignore)) then
          g := null;
        end if;
        if p.game->>'source' = 'steam'
           or (p.game->>'source' = 'manual' and now_ms - coalesce((p.game->>'at')::bigint, 0) < 20 * 60 * 1000) then
          null; -- Steam / a fresh hand-set game wins
        elsif g is not null then
          ng := jsonb_strip_nulls(jsonb_build_object(
            'title', left(g->>'title', 128),
            'platform', coalesce(left(g->>'platform', 24), 'PC'),
            'detail', nullif(left(coalesce(g->>'detail', ''), 80), ''),
            'source', 'discord',
            'at', case
              when (g->>'at') ~ '^[0-9]{12,14}$' and (g->>'at')::bigint <= now_ms then (g->>'at')::bigint
              when p.game->>'title' = g->>'title' and p.game->>'source' = 'discord' then coalesce((p.game->>'at')::bigint, now_ms)
              else now_ms end));
        elsif p.game->>'source' = 'discord' then
          ng := null;
        end if;
      end if;

      -- streaming
      if coalesce(p.show_streaming, true) then
        if s is not null then
          ns := jsonb_strip_nulls(jsonb_build_object(
            'title', left(coalesce(nullif(s->>'title', ''), 'Live now'), 120),
            'platform', left(coalesce(nullif(s->>'platform', ''), 'Live'), 24),
            'url', case when (s->>'url') like 'https://%' then left(s->>'url', 300) end,
            'source', 'discord',
            'at', case when p.streaming->>'title' = s->>'title' and p.streaming->>'source' = 'discord'
                       then coalesce((p.streaming->>'at')::bigint, now_ms) else now_ms end));
        elsif p.streaming->>'source' = 'discord' then
          ns := null;
        end if;
      end if;

      -- music (a directly linked Spotify, source 'spotify', wins)
      if coalesce(p.show_listening, false) and (p.listening is null or p.listening->>'source' = 'discord') then
        if l is not null then
          nl := jsonb_strip_nulls(jsonb_build_object(
            'track', left(l->>'track', 200),
            'artist', left(coalesce(l->>'artist', ''), 200),
            'art', case when (l->>'art') like 'https://%' then left(l->>'art', 300) end,
            'url', case when (l->>'url') like 'https://open.spotify.com/%' then left(l->>'url', 200) end,
            'source', 'discord',
            'at', case when p.listening->>'track' = l->>'track' then coalesce((p.listening->>'at')::bigint, now_ms) else now_ms end));
        elsif p.listening->>'source' = 'discord' then
          nl := null;
        end if;
      end if;

      -- ghost mode hides when you're around, so the bot doesn't say either
      if coalesce(p.ghost, false) then npa := null;
      elsif online and (npa is null or npa < now() - interval '50 seconds') then npa := now(); end if;

      if ng is distinct from p.game or ns is distinct from p.streaming or nl is distinct from p.listening
         or npa is distinct from p.presence_at then
        update public.zt_profiles set game = ng, streaming = ns, listening = nl, presence_at = npa where id = p.id;
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.zt_bot_presence(text, jsonb) from public;
grant execute on function public.zt_bot_presence(text, jsonb) to anon;
