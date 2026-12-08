-- v0.10: DM reactions / poll votes / read receipts travel as mailbox "signals",
-- custom stickers live in each user's own library.

-- signals are not messages: keep them out of the saved chat log
create or replace function public.zt_log_dm() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((new.payload->>'signal')::boolean, false) then return new; end if;
  insert into zt_chat_log (channel, place_id, place_name, from_id, from_name, to_id, to_name, kind, body)
  select 'dm', least(new.from_id::text, new.to_id::text) || ':' || greatest(new.from_id::text, new.to_id::text),
    'DM ' || f.display_name || ' ↔ ' || t.display_name, new.from_id, f.display_name || ' (@' || f.handle || ')',
    new.to_id, t.display_name || ' (@' || t.handle || ')', coalesce(new.payload->>'kind', 'text'),
    case when new.payload->>'kind' = 'poll' then '[poll] ' || coalesce(new.payload->'poll'->>'q', '')
      else zt_log_body(new.payload->>'kind', new.payload->>'text') end
  from zt_profiles f, zt_profiles t where f.id = new.from_id and t.id = new.to_id;
  return new;
end $$;

create table if not exists public.zt_stickers (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (url like 'https://%' and length(url) < 600),
  created_at timestamptz not null default now(),
  unique (owner_id, url)
);
alter table public.zt_stickers enable row level security;
drop policy if exists zt_stickers_own on public.zt_stickers;
create policy zt_stickers_own on public.zt_stickers for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create index if not exists zt_stickers_owner on public.zt_stickers (owner_id, created_at desc);

-- keep libraries small
create or replace function public.zt_sticker_cap() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from zt_stickers where owner_id = new.owner_id) >= 60 then
    raise exception 'Sticker library is full (60). Remove some first.';
  end if;
  return new;
end $$;
drop trigger if exists zt_sticker_cap on public.zt_stickers;
create trigger zt_sticker_cap before insert on public.zt_stickers for each row execute function public.zt_sticker_cap();
