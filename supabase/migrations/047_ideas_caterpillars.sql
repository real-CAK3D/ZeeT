-- Ideas: caterpillar -> cocoon -> butterfly.
--   caterpillar: someone's new idea. Only they and staff can see it (staff check it's kid-safe first).
--   cocoon:      staff let it out; everyone can see it and vote it up.
--   butterfly:   a creator built it into the app. The person who had the idea gets bonus aura, the
--                Butterfly badge, a phone notification, and butterflies on screen next time they open ZeeT.
--   nope:        not this time (only the author and staff see it, with the reason).
create table if not exists public.zt_ideas (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 4 and 80),
  body text not null default '' check (char_length(body) <= 600),
  stage text not null default 'caterpillar' check (stage in ('caterpillar', 'cocoon', 'butterfly', 'nope')),
  votes int not null default 0,
  staff_note text check (char_length(staff_note) <= 300),
  bonus int not null default 0,
  celebrated boolean not null default false,   -- butterflies shown on their screen
  noticed boolean not null default false,      -- Home card dismissed
  created_at timestamptz not null default now(),
  cocoon_at timestamptz,
  butterfly_at timestamptz
);
create index if not exists zt_ideas_stage on public.zt_ideas(stage, votes desc);
create index if not exists zt_ideas_user on public.zt_ideas(user_id);
alter table public.zt_ideas enable row level security;
drop policy if exists zt_ideas_sel on public.zt_ideas;
create policy zt_ideas_sel on public.zt_ideas for select to authenticated
  using (stage in ('cocoon', 'butterfly') or user_id = (select auth.uid()) or public.zt_has_perm('manage_app'));
grant select on public.zt_ideas to authenticated;

create table if not exists public.zt_idea_votes (
  idea_id bigint not null references public.zt_ideas(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);
alter table public.zt_idea_votes enable row level security;
drop policy if exists zt_idea_votes_sel on public.zt_idea_votes;
create policy zt_idea_votes_sel on public.zt_idea_votes for select to authenticated using (user_id = (select auth.uid()));
grant select on public.zt_idea_votes to authenticated;

-- the Life Cycle badge (art: public/badges/c/butterfly.png)
insert into public.zt_badges (key, name, art, description, votable)
values ('butterfly', 'Life Cycle', '/badges/c/butterfly.png', 'Had an idea that grew into a real part of ZeeT', false)
on conflict (key) do nothing;

create or replace function public.zt_idea_submit(p_title text, p_body text) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); nid bigint;
begin
  if me is null or not exists (select 1 from zt_profiles where id = me) then raise exception 'Sign in first'; end if;
  if zt_restriction(me) in ('ban', 'timeout', 'mute') then raise exception 'You can''t send ideas right now'; end if;
  if char_length(btrim(coalesce(p_title, ''))) < 4 then raise exception 'Give your idea a name (4+ letters)'; end if;
  if (select count(*) from zt_ideas where user_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'That''s 5 ideas today. Come back tomorrow with more'; end if;
  insert into zt_ideas (user_id, title, body) values (me, left(btrim(p_title), 80), left(btrim(coalesce(p_body, '')), 600)) returning id into nid;
  return nid;
end $$;
revoke all on function public.zt_idea_submit(text, text) from public, anon;
grant execute on function public.zt_idea_submit(text, text) to authenticated;

create or replace function public.zt_idea_vote(p_id bigint, p_on boolean) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i zt_ideas;
begin
  select * into i from zt_ideas where id = p_id for update;
  if not found or i.stage <> 'cocoon' then raise exception 'You can only vote on cocoons'; end if;
  if i.user_id = me then raise exception 'You can''t vote on your own idea'; end if;
  if zt_restriction(me) in ('ban', 'timeout') then raise exception 'You can''t vote right now'; end if;
  if p_on then insert into zt_idea_votes (idea_id, user_id) values (p_id, me) on conflict do nothing;
  else delete from zt_idea_votes where idea_id = p_id and user_id = me; end if;
  update zt_ideas set votes = (select count(*) from zt_idea_votes where idea_id = p_id) where id = p_id returning votes into i.votes;
  return i.votes;
end $$;
revoke all on function public.zt_idea_vote(bigint, boolean) from public, anon;
grant execute on function public.zt_idea_vote(bigint, boolean) to authenticated;

-- staff move ideas along; only creators can make a butterfly (it pays out aura)
create or replace function public.zt_idea_stage(p_id bigint, p_stage text, p_note text default null, p_bonus int default 10000) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i zt_ideas; creator boolean; give int := greatest(0, least(coalesce(p_bonus, 10000), 100000)); badge text;
begin
  creator := exists (select 1 from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = me and r.key = 'creator');
  if not zt_has_perm('manage_app') then raise exception 'Staff only'; end if;
  if p_stage not in ('caterpillar', 'cocoon', 'butterfly', 'nope') then raise exception 'Unknown stage'; end if;
  select * into i from zt_ideas where id = p_id for update;
  if not found then raise exception 'Idea not found'; end if;
  if i.stage = 'butterfly' then raise exception 'It''s already a butterfly'; end if;
  if p_stage = 'butterfly' and not creator then raise exception 'Only creators can make butterflies'; end if;
  update zt_ideas set stage = p_stage, staff_note = coalesce(nullif(btrim(p_note), ''), staff_note),
    cocoon_at = case when p_stage = 'cocoon' then coalesce(cocoon_at, now()) else cocoon_at end,
    butterfly_at = case when p_stage = 'butterfly' then now() else butterfly_at end,
    bonus = case when p_stage = 'butterfly' then give else bonus end
  where id = p_id;
  if p_stage = 'butterfly' then
    update zt_profiles set points = points + give, points_earned = points_earned + give where id = i.user_id;
    badge := zt_award_badge(i.user_id, 'butterfly', 'idea', me);
    perform zt_queue_push(i.user_id, 'prize', 'Your idea is in ZeeT!', '"' || left(i.title, 60) || '" is now a butterfly. +' || to_char(give, 'FM999,999,999') || ' aura',
      'idea-' || p_id, '/');
  end if;
  perform zt_audit('idea_' || p_stage, jsonb_build_object('idea', p_id, 'title', i.title, 'bonus', case when p_stage = 'butterfly' then give end));
  return jsonb_build_object('ok', true, 'stage', p_stage, 'badge', badge);
end $$;
revoke all on function public.zt_idea_stage(bigint, text, text, int) from public, anon;
grant execute on function public.zt_idea_stage(bigint, text, text, int) to authenticated;

-- on app open: my new butterflies (marks them shown so the butterflies only fly once)
create or replace function public.zt_idea_celebrate() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); out jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'bonus', bonus) order by butterfly_at), '[]') into out
  from zt_ideas where user_id = me and stage = 'butterfly' and not celebrated;
  update zt_ideas set celebrated = true where user_id = me and stage = 'butterfly' and not celebrated;
  return out;
end $$;
revoke all on function public.zt_idea_celebrate() from public, anon;
grant execute on function public.zt_idea_celebrate() to authenticated;

create or replace function public.zt_idea_notice(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update zt_ideas set noticed = true where id = p_id and user_id = auth.uid() $$;
revoke all on function public.zt_idea_notice(bigint) from public, anon;
grant execute on function public.zt_idea_notice(bigint) to authenticated;

-- badges can be awarded for ideas
alter table public.zt_user_badges drop constraint if exists zt_user_badges_via_check;
alter table public.zt_user_badges add constraint zt_user_badges_via_check check (via in ('vote', 'staff', 'auto', 'trade', 'idea'));
