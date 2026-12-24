-- v0.59: bot verification has steps to finish before a creator is asked.
-- zt_bot_verify_steps() lists them with progress; zt_bot_verify_ask() refuses until every one is done.
create or replace function public.zt_bot_verify_steps() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b zt_bots; me uuid := auth.uid(); n_cmds int; n_uses int; days numeric;
begin
  select * into b from zt_bots where owner_id = me;
  if b.owner_id is null then return '[]'::jsonb; end if;
  select count(*), coalesce(sum(uses), 0) into n_cmds, n_uses from zt_custom_cmds where owner_id = me;
  days := extract(epoch from now() - b.created_at) / 86400;
  return jsonb_build_array(
    jsonb_build_object('k', 'name', 'label', 'Give it its own name', 'done', regexp_replace(lower(b.name), '[^a-z]', '', 'g') not like '%zeetbot%' and b.name !~* '[''’]s bot$', 'have', null, 'need', null),
    jsonb_build_object('k', 'age', 'label', 'Have your bot for 3 days', 'done', days >= 3, 'have', least(floor(days), 3), 'need', 3),
    jsonb_build_object('k', 'cmds', 'label', 'Make 5 commands', 'done', n_cmds >= 5, 'have', least(n_cmds, 5), 'need', 5),
    jsonb_build_object('k', 'uses', 'label', 'Get your commands used 20 times', 'done', n_uses >= 20, 'have', least(n_uses, 20), 'need', 20),
    jsonb_build_object('k', 'care', 'label', 'Keep it oiled (in the last 2 days)', 'done', b.oiled_at is not null and b.oiled_at > now() - interval '2 days', 'have', null, 'need', null),
    jsonb_build_object('k', 'standing', 'label', 'No timeouts or mutes on your account', 'done', coalesce(zt_restriction(me), 'none') not in ('ban', 'timeout', 'mute'), 'have', null, 'need', null)
  );
end $$;
revoke all on function public.zt_bot_verify_steps() from public, anon;
grant execute on function public.zt_bot_verify_steps() to authenticated;

create or replace function public.zt_bot_verify_ask() returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_bots; left_ text;
begin
  perform zt_need_bot();
  perform zt_bot_get();
  select * into b from zt_bots where owner_id = auth.uid();
  if b.verify_state = 'verified' then raise exception 'Your bot is already verified'; end if;
  if b.verify_state = 'asked' then raise exception 'Already waiting for a creator'; end if;
  select string_agg(s->>'label', ', ') into left_ from jsonb_array_elements(zt_bot_verify_steps()) s where not (s->>'done')::boolean;
  if left_ is not null then raise exception 'Finish these first: %', left_; end if;
  update zt_bots set verify_state = 'asked', verify_note = null where owner_id = auth.uid();
  return zt_bot_get();
end $$;
revoke all on function public.zt_bot_verify_ask() from public, anon;
grant execute on function public.zt_bot_verify_ask() to authenticated;
