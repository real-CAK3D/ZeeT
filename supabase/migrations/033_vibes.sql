-- Vibes: status posts your gang can see, heart and reply to.
create table if not exists public.zt_vibes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  text text not null default '' check (char_length(text) <= 500),
  mood text check (char_length(mood) <= 16),
  bg text check (char_length(bg) <= 24),
  image_url text check (image_url is null or image_url like 'https://%'),
  like_count int not null default 0,
  reply_count int not null default 0,
  created_at timestamptz not null default now(),
  check (char_length(text) > 0 or image_url is not null)
);
create index if not exists zt_vibes_user on public.zt_vibes (user_id, created_at desc);
create index if not exists zt_vibes_time on public.zt_vibes (created_at desc);

create table if not exists public.zt_vibe_likes (
  vibe_id uuid not null references public.zt_vibes(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (vibe_id, user_id)
);
create table if not exists public.zt_vibe_replies (
  id uuid primary key default gen_random_uuid(),
  vibe_id uuid not null references public.zt_vibes(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists zt_vibe_replies_vibe on public.zt_vibe_replies (vibe_id, created_at);

-- I can see a vibe if it's mine or the poster is in my gang (and nobody blocked anybody)
create or replace function public.zt_can_see_vibe(p_vibe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from zt_vibes v where v.id = p_vibe
      and (v.user_id = auth.uid() or (zt_is_friend(auth.uid(), v.user_id) and not zt_is_blocked(auth.uid(), v.user_id)))
  )
$$;
revoke execute on function public.zt_can_see_vibe(uuid) from public, anon;
grant execute on function public.zt_can_see_vibe(uuid) to authenticated;

alter table public.zt_vibes enable row level security;
alter table public.zt_vibe_likes enable row level security;
alter table public.zt_vibe_replies enable row level security;

drop policy if exists zt_vibes_read on public.zt_vibes;
create policy zt_vibes_read on public.zt_vibes for select to authenticated
  using (user_id = auth.uid() or (zt_is_friend(auth.uid(), user_id) and not zt_is_blocked(auth.uid(), user_id)));
drop policy if exists zt_vibes_post on public.zt_vibes;
create policy zt_vibes_post on public.zt_vibes for insert to authenticated
  with check (user_id = auth.uid() and zt_restriction(auth.uid()) is null and like_count = 0 and reply_count = 0);
drop policy if exists zt_vibes_del on public.zt_vibes;
create policy zt_vibes_del on public.zt_vibes for delete to authenticated using (user_id = auth.uid());

drop policy if exists zt_vibe_likes_read on public.zt_vibe_likes;
create policy zt_vibe_likes_read on public.zt_vibe_likes for select to authenticated using (zt_can_see_vibe(vibe_id));
drop policy if exists zt_vibe_likes_add on public.zt_vibe_likes;
create policy zt_vibe_likes_add on public.zt_vibe_likes for insert to authenticated with check (user_id = auth.uid() and zt_can_see_vibe(vibe_id));
drop policy if exists zt_vibe_likes_del on public.zt_vibe_likes;
create policy zt_vibe_likes_del on public.zt_vibe_likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists zt_vibe_replies_read on public.zt_vibe_replies;
create policy zt_vibe_replies_read on public.zt_vibe_replies for select to authenticated using (zt_can_see_vibe(vibe_id));
drop policy if exists zt_vibe_replies_add on public.zt_vibe_replies;
create policy zt_vibe_replies_add on public.zt_vibe_replies for insert to authenticated
  with check (user_id = auth.uid() and zt_can_see_vibe(vibe_id) and zt_restriction(auth.uid()) is null);
-- my own reply, or any reply on my own vibe
drop policy if exists zt_vibe_replies_del on public.zt_vibe_replies;
create policy zt_vibe_replies_del on public.zt_vibe_replies for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from zt_vibes v where v.id = vibe_id and v.user_id = auth.uid()));

grant select, insert, delete on public.zt_vibes, public.zt_vibe_likes, public.zt_vibe_replies to authenticated;

-- keep the counts right; slow down spam (20 vibes a day, 60 replies an hour)
create or replace function public.zt_vibe_counts()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'zt_vibe_likes' then
    update zt_vibes set like_count = (select count(*) from zt_vibe_likes where vibe_id = coalesce(new.vibe_id, old.vibe_id)) where id = coalesce(new.vibe_id, old.vibe_id);
  else
    if tg_op = 'INSERT' and (select count(*) from zt_vibe_replies where user_id = new.user_id and created_at > now() - interval '1 hour') > 60 then
      raise exception 'Slow down, you''re yapping too fast';
    end if;
    update zt_vibes set reply_count = (select count(*) from zt_vibe_replies where vibe_id = coalesce(new.vibe_id, old.vibe_id)) where id = coalesce(new.vibe_id, old.vibe_id);
  end if;
  return null;
end $$;
drop trigger if exists zt_vibe_likes_count on public.zt_vibe_likes;
create trigger zt_vibe_likes_count after insert or delete on public.zt_vibe_likes for each row execute function public.zt_vibe_counts();
drop trigger if exists zt_vibe_replies_count on public.zt_vibe_replies;
create trigger zt_vibe_replies_count after insert or delete on public.zt_vibe_replies for each row execute function public.zt_vibe_counts();

create or replace function public.zt_vibe_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from zt_vibes where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s 20 vibes today. Post more tomorrow';
  end if;
  return new;
end $$;
drop trigger if exists zt_vibe_limit on public.zt_vibes;
create trigger zt_vibe_limit before insert on public.zt_vibes for each row execute function public.zt_vibe_limit();
