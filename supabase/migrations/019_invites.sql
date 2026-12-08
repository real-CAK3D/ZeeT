-- v0.10: invite rewards. A new account (first 3 days) can say who invited them, using that
-- person's friend link. They get 250 points straight away; the inviter gets 1,000 points once
-- the new person has really used ZeeT (earned 1,000 points), so throwaway accounts earn nothing.
alter table public.zt_profiles add column if not exists invited_by uuid references public.zt_profiles(id) on delete set null;
alter table public.zt_profiles add column if not exists invite_paid boolean not null default false;
alter table public.zt_profiles add column if not exists invites_count int not null default 0;

create or replace function public.zt_claim_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me zt_profiles; inviter uuid;
begin
  select * into me from zt_profiles where id = auth.uid();
  if not found then return jsonb_build_object('ok', false, 'reason', 'No profile'); end if;
  if me.invited_by is not null then return jsonb_build_object('ok', false, 'reason', 'Already counted'); end if;
  if me.created_at < now() - interval '3 days' then return jsonb_build_object('ok', false, 'reason', 'Only new accounts can be invited'); end if;
  select id into inviter from zt_profiles where friend_code = upper(trim(p_code)) or handle = lower(trim(p_code));
  if inviter is null or inviter = me.id then return jsonb_build_object('ok', false, 'reason', 'Unknown invite'); end if;
  update zt_profiles set invited_by = inviter, points = points + 250, points_earned = points_earned + 250 where id = me.id;
  return jsonb_build_object('ok', true, 'bonus', 250);
end $$;
revoke all on function public.zt_claim_invite(text) from public, anon;
grant execute on function public.zt_claim_invite(text) to authenticated;

create or replace function public.zt_invite_payout() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.invited_by is not null and not new.invite_paid and new.points_earned >= 1000 then
    new.invite_paid := true;
    update zt_profiles set points = points + 1000, points_earned = points_earned + 1000, invites_count = invites_count + 1
      where id = new.invited_by;
  end if;
  return new;
end $$;
drop trigger if exists zt_invite_payout on public.zt_profiles;
create trigger zt_invite_payout before update of points_earned on public.zt_profiles
  for each row when (new.invited_by is not null and not new.invite_paid) execute function public.zt_invite_payout();

-- people I invited (for the Progress screen)
create or replace function public.zt_my_invites() returns table (id uuid, display_name text, avatar text, color text, paid boolean, joined timestamptz)
language sql stable security definer set search_path = public as $$
  select id, display_name, avatar, color, invite_paid, created_at from zt_profiles where invited_by = auth.uid() order by created_at desc limit 100 $$;
revoke all on function public.zt_my_invites() from public, anon;
grant execute on function public.zt_my_invites() to authenticated;
