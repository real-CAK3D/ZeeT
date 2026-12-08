-- 011: community badges (votes + limited runs), Discord-style support tickets,
-- the safety chat log with twice-daily .md transcripts, and a staff audit trail.

-- ======================= permissions =======================
-- new: manage_badges, view_transcripts. view_audit is creator-only (comes with 'all').
update public.zt_roles set perms = (select array_agg(distinct x) from unnest(perms || array['manage_badges','view_transcripts']) x)
  where key = 'admin';
update public.zt_roles set perms = (select array_agg(distinct x) from unnest(perms || array['manage_badges']) x)
  where key = 'mod';

-- a role editor may only grant perms it holds; zt_save_role already enforces that generically.

-- ======================= staff audit =======================
create table if not exists public.zt_staff_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.zt_profiles(id) on delete set null,
  actor_name text,
  action text not null,
  detail jsonb not null default '{}'
);
create index if not exists zt_staff_audit_at on public.zt_staff_audit(at desc);
alter table public.zt_staff_audit enable row level security;
drop policy if exists zt_staff_audit_sel on public.zt_staff_audit;
create policy zt_staff_audit_sel on public.zt_staff_audit for select to authenticated using (public.zt_has_perm('view_audit'));
grant select on public.zt_staff_audit to authenticated;

create or replace function public.zt_audit(p_action text, p_detail jsonb) returns void
language sql security definer set search_path = public as $$
  insert into zt_staff_audit (actor_id, actor_name, action, detail)
  select auth.uid(), (select display_name || ' (@' || handle || ')' from zt_profiles where id = auth.uid()), p_action, coalesce(p_detail, '{}') $$;
revoke all on function public.zt_audit(text, jsonb) from public, anon, authenticated;

-- ======================= badges =======================
create table if not exists public.zt_badges (
  key text primary key check (key ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  art text not null check (char_length(art) <= 300),
  description text not null default '' check (char_length(description) <= 200),
  votable boolean not null default true,
  votes_needed int check (votes_needed between 1 and 1000),   -- null = app default
  max_supply int check (max_supply between 1 and 100000),     -- null = unlimited; set = a limited run
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.zt_user_badges (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  badge_key text not null references public.zt_badges(key) on delete cascade on update cascade,
  serial int not null,
  via text not null check (via in ('vote','staff')),
  awarded_by uuid references public.zt_profiles(id) on delete set null,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_key),
  unique (badge_key, serial)
);
create table if not exists public.zt_badge_votes (
  voter_id uuid not null references public.zt_profiles(id) on delete cascade,
  target_id uuid not null references public.zt_profiles(id) on delete cascade,
  badge_key text not null references public.zt_badges(key) on delete cascade on update cascade,
  created_at timestamptz not null default now(),
  primary key (voter_id, target_id, badge_key),
  check (voter_id <> target_id)
);
create index if not exists zt_badge_votes_target on public.zt_badge_votes(target_id, badge_key);

alter table public.zt_badges enable row level security;
alter table public.zt_user_badges enable row level security;
alter table public.zt_badge_votes enable row level security;
drop policy if exists zt_badges_sel on public.zt_badges;
create policy zt_badges_sel on public.zt_badges for select to authenticated using (true);
drop policy if exists zt_user_badges_sel on public.zt_user_badges;
create policy zt_user_badges_sel on public.zt_user_badges for select to authenticated using (true);
drop policy if exists zt_badge_votes_sel on public.zt_badge_votes;
create policy zt_badge_votes_sel on public.zt_badge_votes for select to authenticated using (voter_id = auth.uid());
grant select on public.zt_badges, public.zt_user_badges, public.zt_badge_votes to authenticated;

insert into public.zt_badges (key, name, art, description, votable, max_supply, sort) values
  ('aura-farmer','Aura Farmer','/badges/c/aura-farmer.png','Always farming that aura',true,null,10),
  ('certified-yapper','Certified Yapper','/badges/c/certified-yapper.png','Never runs out of things to say',true,null,11),
  ('goated','Goated','/badges/c/goated.png','The greatest',true,null,12),
  ('locked-in','Locked In','/badges/c/locked-in.png','Focused and grinding',true,null,13),
  ('big-w','Big W','/badges/c/big-w.png','Takes the win',true,null,14),
  ('main-character','Main Character','/badges/c/main-character.png','Main character energy',true,null,15),
  ('clutch','Clutch','/badges/c/clutch.png','Comes through when it counts',true,null,16),
  ('night-owl','Night Owl','/badges/c/night-owl.png','Up way too late',true,null,17),
  ('vibe-master','Vibe Master','/badges/c/vibe-master.png','Sets the vibe',true,null,18),
  ('side-quest','Side Quest','/badges/c/side-quest.png','Always off on an adventure',true,null,19),
  ('certified-rizzler','Certified Rizzler','/badges/c/certified-rizzler.png','Unmatched rizz',true,null,20),
  ('no-cap','No Cap','/badges/c/no-cap.png','Keeps it real',true,null,21),
  ('social-butterfly','Social Butterfly','/badges/c/social-butterfly.png','Friends with everyone',true,null,22),
  ('legend','Legend','/badges/c/legend.png','A true legend',true,null,23),
  ('community-hero','Community Hero','/badges/c/community-hero.png','Helps everyone out',true,null,24),
  ('chill-mode','Chill Mode','/badges/c/chill-mode.png','Permanently on vacation',true,null,25),
  ('chill-zzz','Nap Mode','/badges/c/chill-zzz.png','Chill mode: sleepy edition',true,null,26),
  ('afk-legend','AFK Legend','/badges/c/afk-legend.png','Here... technically',true,null,27),
  ('fomo','FOMO','/badges/c/fomo.png','Can''t miss a thing',true,null,28),
  ('mvp','MVP','/badges/c/mvp.png','Most valuable player',true,null,29),
  ('royalty','Royalty','/badges/c/royalty.png','Treat them like royalty',true,null,30),
  ('elite','Elite','/badges/c/elite.png','A cut above',true,null,31),
  ('menace','Menace','/badges/c/menace.png','A lovable menace',true,null,32),
  ('tryhard','Tryhard','/badges/c/tryhard.png','Sweats every game',true,null,33),
  ('gamer','Gamer','/badges/c/gamer.png','Lives for games',true,null,34),
  ('gym-rat','Gym Rat','/badges/c/gym-rat.png','Never skips a workout',true,null,35),
  ('study-mode','Study Mode','/badges/c/study-mode.png','Books first',true,null,36),
  ('binge-watcher','Binge Watcher','/badges/c/binge-watcher.png','Just one more episode',true,null,37),
  ('grind-mode','Grind Mode','/badges/c/grind-mode.png','Always grinding',true,null,38),
  ('touch-grass','Touch Grass','/badges/c/touch-grass.png','Needs to go outside',true,null,39),
  ('retro-gamer','Retro Gamer','/badges/c/retro-gamer.png','Old school forever',true,null,40),
  ('vr-explorer','VR Explorer','/badges/c/vr-explorer.png','Lives in VR',true,null,41),
  ('explorer','Explorer','/badges/c/explorer.png','Tries everything first',true,null,42),
  ('achievement-hunter','Achievement Hunter','/badges/c/achievement-hunter.png','Gotta get them all',true,null,43),
  -- limited runs, handed out by staff
  ('founder','Founder','/badges/c/founder.png','One of the people who built ZeeT',false,5,1),
  ('og','OG','/badges/c/og.png','Here from the very start',false,10,2),
  ('day-one','Day One','/badges/c/day-one.png','Joined on day one',false,25,3)
on conflict (key) do nothing;

create or replace function public.zt_badge_votes_needed(p_key text) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select votes_needed from zt_badges where key = p_key),
                  nullif((select data->>'badge_votes' from zt_app_config where id = 1), '')::int, 5) $$;

-- hand out one badge, respecting a limited run; serial numbers count up (#1, #2, ...)
create or replace function public.zt_award_badge(p_user uuid, p_key text, p_via text, p_by uuid) returns text
language plpgsql security definer set search_path = public as $$
declare b zt_badges; issued int; nxt int;
begin
  select * into b from zt_badges where key = p_key for update;
  if not found or not b.active then return 'inactive'; end if;
  if exists (select 1 from zt_user_badges where user_id = p_user and badge_key = p_key) then return 'has'; end if;
  select count(*), coalesce(max(serial), 0) + 1 into issued, nxt from zt_user_badges where badge_key = p_key;
  if b.max_supply is not null and issued >= b.max_supply then return 'sold_out'; end if;
  insert into zt_user_badges (user_id, badge_key, serial, via, awarded_by) values (p_user, p_key, nxt, p_via, p_by);
  return 'awarded';
end $$;
revoke all on function public.zt_award_badge(uuid, text, text, uuid) from public, anon, authenticated;

create or replace function public.zt_vote_badge(p_target uuid, p_key text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b zt_badges; n int; need int; st text := 'voted';
begin
  if me is null then raise exception 'Not signed in'; end if;
  if me = p_target then raise exception 'You can''t vote for yourself'; end if;
  select * into b from zt_badges where key = p_key;
  if not found or not b.active or not b.votable then raise exception 'That badge isn''t up for votes'; end if;
  if exists (select 1 from zt_blocks where (user_id = me and blocked_id = p_target) or (user_id = p_target and blocked_id = me)) then
    raise exception 'You can''t vote for this person'; end if;
  if p_on then
    insert into zt_badge_votes (voter_id, target_id, badge_key) values (me, p_target, p_key) on conflict do nothing;
  else
    delete from zt_badge_votes where voter_id = me and target_id = p_target and badge_key = p_key; st := 'unvoted';
  end if;
  select count(*) into n from zt_badge_votes where target_id = p_target and badge_key = p_key;
  need := zt_badge_votes_needed(p_key);
  if p_on and n >= need then st := zt_award_badge(p_target, p_key, 'vote', null); end if;
  return jsonb_build_object('votes', n, 'needed', need, 'status', st);
end $$;

-- votes per badge for one person, and which ones I voted for
create or replace function public.zt_badge_tally(p_target uuid)
returns table (badge_key text, votes int, mine boolean, needed int)
language sql stable security definer set search_path = public as $$
  select b.key, (select count(*)::int from zt_badge_votes v where v.target_id = p_target and v.badge_key = b.key),
         exists (select 1 from zt_badge_votes v where v.target_id = p_target and v.badge_key = b.key and v.voter_id = auth.uid()),
         zt_badge_votes_needed(b.key)
  from zt_badges b where b.active and b.votable $$;

create or replace function public.zt_give_badge(p_user uuid, p_key text, p_on boolean) returns text
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if not zt_has_perm('manage_badges') then raise exception 'Not allowed'; end if;
  if p_on then r := zt_award_badge(p_user, p_key, 'staff', auth.uid());
  else delete from zt_user_badges where user_id = p_user and badge_key = p_key; r := 'removed'; end if;
  perform zt_audit(case when p_on then 'badge.give' else 'badge.take' end, jsonb_build_object('user', p_user, 'badge', p_key, 'result', r));
  return r;
end $$;

create or replace function public.zt_save_badge(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare k text := lower(trim(p->>'key')); issued int; sup int := nullif(p->>'max_supply', '')::int;
begin
  if not zt_has_perm('manage_badges') then raise exception 'Not allowed'; end if;
  select count(*) into issued from zt_user_badges where badge_key = k;
  if sup is not null and sup < issued then raise exception 'Already % handed out: the run can''t be smaller than that', issued; end if;
  insert into zt_badges (key, name, art, description, votable, votes_needed, max_supply, active, sort)
  values (k, trim(p->>'name'), p->>'art', coalesce(p->>'description', ''), coalesce((p->>'votable')::boolean, true),
          nullif(p->>'votes_needed', '')::int, sup, coalesce((p->>'active')::boolean, true), coalesce(nullif(p->>'sort', '')::int, 100))
  on conflict (key) do update set name = excluded.name, art = excluded.art, description = excluded.description,
    votable = excluded.votable, votes_needed = excluded.votes_needed, max_supply = excluded.max_supply,
    active = excluded.active, sort = excluded.sort;
  perform zt_audit('badge.save', p);
  return k;
end $$;

create or replace function public.zt_delete_badge(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('manage_badges') then raise exception 'Not allowed'; end if;
  delete from zt_badges where key = p_key;
  perform zt_audit('badge.delete', jsonb_build_object('badge', p_key));
end $$;

-- ======================= support tickets =======================
create table if not exists public.zt_tickets (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('report','help','appeal','bug','other')),
  subject text not null check (char_length(subject) between 1 and 120),
  status text not null default 'open' check (status in ('open','claimed','resolved','closed')),
  tier int not null default 60,            -- lowest staff rank that can see it: 60 support, 90 admins, 100 creators
  opener_id uuid references public.zt_profiles(id) on delete set null,
  opener_name text,
  target_id uuid references public.zt_profiles(id) on delete set null,
  target_name text,
  assignee_id uuid references public.zt_profiles(id) on delete set null,
  evidence jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.zt_ticket_msgs (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.zt_tickets(id) on delete cascade,
  author_id uuid references public.zt_profiles(id) on delete set null,
  author_name text,
  body text not null check (char_length(body) between 1 and 4000),
  internal boolean not null default false,  -- staff-only note
  system boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists zt_tickets_open on public.zt_tickets(status, updated_at desc);
create index if not exists zt_ticket_msgs_t on public.zt_ticket_msgs(ticket_id, id);

create or replace function public.zt_ticket_staff(t public.zt_tickets) returns boolean language sql stable security definer set search_path = public as $$
  select zt_has_perm('view_reports') and zt_my_top() >= t.tier and coalesce(t.target_id <> auth.uid(), true) $$;

alter table public.zt_tickets enable row level security;
alter table public.zt_ticket_msgs enable row level security;
drop policy if exists zt_tickets_sel on public.zt_tickets;
create policy zt_tickets_sel on public.zt_tickets for select to authenticated using (opener_id = auth.uid() or public.zt_ticket_staff(zt_tickets.*));
drop policy if exists zt_ticket_msgs_sel on public.zt_ticket_msgs;
create policy zt_ticket_msgs_sel on public.zt_ticket_msgs for select to authenticated using (
  exists (select 1 from public.zt_tickets t where t.id = ticket_id and (public.zt_ticket_staff(t) or (t.opener_id = auth.uid() and not internal))));
grant select on public.zt_tickets, public.zt_ticket_msgs to authenticated;

create or replace function public.zt_my_label() returns text language sql stable security definer set search_path = public as $$
  select display_name || ' (@' || handle || ')' from zt_profiles where id = auth.uid() $$;

create or replace function public.zt_open_ticket(p_kind text, p_subject text, p_body text, p_target uuid default null, p_evidence jsonb default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tid bigint; t int; recent int; tt int;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select count(*) into recent from zt_tickets where opener_id = me and created_at > now() - interval '1 day';
  if recent >= 15 then raise exception 'You''ve sent a lot of tickets today. Please wait for staff to reply.'; end if;
  -- a report about staff goes straight above them
  tt := case when p_target is null then 0 else zt_top_of(p_target) end;
  t := case when tt >= 90 then 100 when tt >= 60 then 90 else 60 end;
  insert into zt_tickets (kind, subject, tier, opener_id, opener_name, target_id, target_name, evidence)
  values (p_kind, left(trim(p_subject), 120), t, me, zt_my_label(), p_target,
          (select display_name || ' (@' || handle || ')' from zt_profiles where id = p_target), p_evidence)
  returning id into tid;
  insert into zt_ticket_msgs (ticket_id, author_id, author_name, body) values (tid, me, zt_my_label(), left(trim(p_body), 4000));
  return tid;
end $$;

create or replace function public.zt_ticket_reply(p_id bigint, p_body text, p_internal boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare t zt_tickets; staff boolean;
begin
  select * into t from zt_tickets where id = p_id;
  if not found then raise exception 'Ticket not found'; end if;
  staff := zt_ticket_staff(t);
  if not staff and t.opener_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if not staff and t.status = 'closed' then raise exception 'This ticket is closed. Open a new one if you still need help.'; end if;
  insert into zt_ticket_msgs (ticket_id, author_id, author_name, body, internal)
  values (p_id, auth.uid(), zt_my_label(), left(trim(p_body), 4000), staff and coalesce(p_internal, false));
  update zt_tickets set updated_at = now(),
    status = case when staff and status = 'open' then 'claimed' when not staff and status = 'resolved' then 'open' else status end,
    assignee_id = case when staff and assignee_id is null then auth.uid() else assignee_id end
  where id = p_id;
end $$;

-- claim / escalate / resolve / close / reopen
create or replace function public.zt_ticket_action(p_id bigint, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare t zt_tickets; staff boolean; msg text; nt int;
begin
  select * into t from zt_tickets where id = p_id;
  if not found then raise exception 'Ticket not found'; end if;
  staff := zt_ticket_staff(t);
  if p_action = 'close' and t.opener_id = auth.uid() and not staff then
    update zt_tickets set status = 'closed', updated_at = now() where id = p_id;
    insert into zt_ticket_msgs (ticket_id, author_name, body, system) values (p_id, 'ZeeT', 'Closed by the person who opened it', true);
    return;
  end if;
  if not staff then raise exception 'Not allowed'; end if;
  if p_action = 'claim' then
    update zt_tickets set assignee_id = auth.uid(), status = case when status = 'open' then 'claimed' else status end, updated_at = now() where id = p_id;
    msg := zt_my_label() || ' is looking into this';
  elsif p_action = 'escalate' then
    nt := case when t.tier < 90 then 90 else 100 end;
    if t.tier >= 100 then raise exception 'Already with the creators'; end if;
    update zt_tickets set tier = nt, status = 'open', assignee_id = null, updated_at = now() where id = p_id;
    msg := 'Escalated to ' || case when nt = 100 then 'the creators' else 'admins' end || ' by ' || zt_my_label();
  elsif p_action in ('resolve','close') then
    if not zt_has_perm('manage_reports') then raise exception 'Only moderators and up can close tickets. Escalate it instead.'; end if;
    update zt_tickets set status = case when p_action = 'resolve' then 'resolved' else 'closed' end, updated_at = now() where id = p_id;
    msg := initcap(p_action) || 'd by ' || zt_my_label();
  elsif p_action = 'reopen' then
    update zt_tickets set status = 'open', updated_at = now() where id = p_id;
    msg := 'Reopened by ' || zt_my_label();
  else raise exception 'Unknown action'; end if;
  insert into zt_ticket_msgs (ticket_id, author_name, body, system) values (p_id, 'ZeeT', msg, true);
  perform zt_audit('ticket.' || p_action, jsonb_build_object('ticket', p_id));
end $$;

-- move the old reports into tickets (once)
insert into public.zt_tickets (kind, subject, opener_id, opener_name, target_id, target_name, evidence, created_at, updated_at)
select 'report', 'Report: ' || left(r.reason, 100), r.reporter_id,
  (select display_name || ' (@' || handle || ')' from public.zt_profiles where id = r.reporter_id), r.target_id,
  (select display_name || ' (@' || handle || ')' from public.zt_profiles where id = r.target_id),
  jsonb_build_object('room_id', r.room_id, 'migrated_report', r.id), r.created_at, r.created_at
from public.zt_reports r
where not exists (select 1 from public.zt_tickets t where (t.evidence->>'migrated_report')::bigint = r.id);
insert into public.zt_ticket_msgs (ticket_id, author_id, author_name, body, created_at)
select t.id, t.opener_id, t.opener_name, r.reason, r.created_at from public.zt_tickets t
join public.zt_reports r on r.id = (t.evidence->>'migrated_report')::bigint
where not exists (select 1 from public.zt_ticket_msgs m where m.ticket_id = t.id);

-- ======================= safety chat log + transcripts =======================
create table if not exists public.zt_chat_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  channel text not null check (channel in ('dm','room')),
  place_id text not null,
  place_name text not null default '',
  from_id uuid references public.zt_profiles(id) on delete set null,
  from_name text not null default '',
  to_id uuid references public.zt_profiles(id) on delete set null,
  to_name text,
  kind text not null default 'text',
  body text not null default ''
);
create index if not exists zt_chat_log_at on public.zt_chat_log(at desc);
create index if not exists zt_chat_log_from on public.zt_chat_log(from_id, at desc);
alter table public.zt_chat_log enable row level security;  -- no policies: only the functions below read or write it

create or replace function public.zt_log_body(p_kind text, p_text text) returns text language sql immutable as $$
  select case coalesce(p_kind, 'text') when 'image' then '[photo]' || coalesce(nullif(' ' || p_text, ' '), '')
    when 'voice' then '[voice note]' when 'gif' then '[gif]' when 'sticker' then '[sticker] ' || coalesce(p_text, '')
    else left(coalesce(p_text, ''), 4000) end $$;

-- every DM is logged as it's sent (the mailbox copy is still deleted once delivered)
create or replace function public.zt_log_dm() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into zt_chat_log (channel, place_id, place_name, from_id, from_name, to_id, to_name, kind, body)
  select 'dm', least(new.from_id::text, new.to_id::text) || ':' || greatest(new.from_id::text, new.to_id::text),
    'DM ' || f.display_name || ' ↔ ' || t.display_name, new.from_id, f.display_name || ' (@' || f.handle || ')',
    new.to_id, t.display_name || ' (@' || t.handle || ')', coalesce(new.payload->>'kind', 'text'),
    zt_log_body(new.payload->>'kind', new.payload->>'text')
  from zt_profiles f, zt_profiles t where f.id = new.from_id and t.id = new.to_id;
  return new;
end $$;
drop trigger if exists zt_mailbox_log on public.zt_mailbox;
create trigger zt_mailbox_log after insert on public.zt_mailbox for each row execute function public.zt_log_dm();

-- room chat travels peer to peer, so the sender's app files a copy
create or replace function public.zt_log_room_chat(p_room uuid, p_text text, p_kind text default 'text') returns void
language plpgsql security definer set search_path = public as $$
declare rn text;
begin
  if auth.uid() is null then return; end if;
  select name into rn from zt_rooms where id = p_room;
  if rn is null then return; end if;
  insert into zt_chat_log (channel, place_id, place_name, from_id, from_name, kind, body)
  values ('room', p_room::text, 'Room ' || rn, auth.uid(), zt_my_label(), coalesce(p_kind, 'text'), zt_log_body(p_kind, p_text));
end $$;

-- staff search (every search is written to the audit trail)
create or replace function public.zt_search_chat(p_text text default null, p_user text default null, p_from timestamptz default null,
  p_to timestamptz default null, p_channel text default null, p_limit int default 200)
returns setof public.zt_chat_log language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('view_transcripts') then raise exception 'Not allowed'; end if;
  perform zt_audit('transcript.search', jsonb_build_object('text', p_text, 'user', p_user, 'from', p_from, 'to', p_to, 'channel', p_channel));
  return query select * from zt_chat_log l
  where (p_text is null or p_text = '' or l.body ilike '%' || p_text || '%')
    and (p_user is null or p_user = '' or l.from_name ilike '%' || p_user || '%' or coalesce(l.to_name, '') ilike '%' || p_user || '%')
    and (p_from is null or l.at >= p_from) and (p_to is null or l.at <= p_to)
    and (p_channel is null or p_channel = '' or l.channel = p_channel)
  order by l.at desc limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end $$;

create table if not exists public.zt_transcripts (
  day date primary key,
  md text not null,
  msg_count int not null default 0,
  built_at timestamptz not null default now()
);
alter table public.zt_transcripts enable row level security;
drop policy if exists zt_transcripts_sel on public.zt_transcripts;
create policy zt_transcripts_sel on public.zt_transcripts for select to authenticated using (public.zt_has_perm('view_transcripts'));
grant select on public.zt_transcripts to authenticated;

-- one Markdown file per day (UTC), rebuilt every 12 hours
create or replace function public.zt_build_transcript(p_day date) returns int
language plpgsql security definer set search_path = public as $$
declare md text; n int; place record; line record;
begin
  if auth.uid() is not null and not zt_has_perm('view_transcripts') then raise exception 'Not allowed'; end if;
  select count(*) into n from zt_chat_log where at >= p_day and at < p_day + 1;
  md := '# ZeeT transcript: ' || to_char(p_day, 'YYYY-MM-DD') || E' (UTC)\n\n'
     || '_Built ' || to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI') || ' UTC · ' || n || E' messages · confidential: staff use only_\n';
  for place in select place_id, max(place_name) pn, max(channel) ch, count(*) c from zt_chat_log
               where at >= p_day and at < p_day + 1 group by place_id order by max(channel), max(place_name) loop
    md := md || E'\n## ' || place.pn || ' (' || place.c || E')\n\n';
    for line in select at, from_name, body from zt_chat_log where place_id = place.place_id and at >= p_day and at < p_day + 1 order by at loop
      md := md || '- `' || to_char(line.at at time zone 'utc', 'HH24:MI:SS') || '` **' || replace(line.from_name, '*', '') || '**: '
         || replace(replace(line.body, E'\n', ' '), E'\r', '') || E'\n';
    end loop;
  end loop;
  insert into zt_transcripts (day, md, msg_count, built_at) values (p_day, md, n, now())
  on conflict (day) do update set md = excluded.md, msg_count = excluded.msg_count, built_at = now();
  if auth.uid() is not null then perform zt_audit('transcript.build', jsonb_build_object('day', p_day)); end if;
  return n;
end $$;
revoke all on function public.zt_build_transcript(date) from anon;

-- reading a day's file is audited too
create or replace function public.zt_get_transcript(p_day date) returns text
language plpgsql security definer set search_path = public as $$
declare md text;
begin
  if not zt_has_perm('view_transcripts') then raise exception 'Not allowed'; end if;
  select t.md into md from zt_transcripts t where t.day = p_day;
  perform zt_audit('transcript.download', jsonb_build_object('day', p_day));
  return md;
end $$;

-- keep 90 days, as the Privacy Policy says
create or replace function public.zt_prune_logs() returns void language sql security definer set search_path = public as $$
  delete from zt_chat_log where at < now() - interval '90 days';
  delete from zt_transcripts where day < (now() - interval '90 days')::date;
  delete from zt_staff_audit where at < now() - interval '365 days' $$;
revoke all on function public.zt_prune_logs() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname in ('zt-transcripts', 'zt-prune-logs');
select cron.schedule('zt-transcripts', '0 0,12 * * *',
  $$select public.zt_build_transcript(((now() at time zone 'utc') - interval '1 hour')::date);
    select public.zt_build_transcript((now() at time zone 'utc')::date);$$);
select cron.schedule('zt-prune-logs', '30 3 * * *', $$select public.zt_prune_logs();$$);

-- ======================= terms versions like 2026-12-08.2 =======================
create or replace function public.zt_accept_terms(p_version text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_version !~ '^\d{4}-\d{2}-\d{2}(\.\d{1,2})?$' then raise exception 'Bad version'; end if;
  update zt_profiles set terms_version = p_version, terms_accepted_at = now() where id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

-- functions callable by signed-in people only
revoke all on function public.zt_vote_badge(uuid, text, boolean), public.zt_badge_tally(uuid), public.zt_give_badge(uuid, text, boolean),
  public.zt_save_badge(jsonb), public.zt_delete_badge(text), public.zt_open_ticket(text, text, text, uuid, jsonb),
  public.zt_ticket_reply(bigint, text, boolean), public.zt_ticket_action(bigint, text), public.zt_log_room_chat(uuid, text, text),
  public.zt_search_chat(text, text, timestamptz, timestamptz, text, int), public.zt_get_transcript(date) from anon;
