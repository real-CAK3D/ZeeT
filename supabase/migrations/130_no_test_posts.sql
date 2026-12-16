-- Posts from test accounts never get copied to the ZeeT Chat Discord.
create or replace function public.zt_bot_outbox(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'new_ideas', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'body', i.body, 'by', p.display_name, 'stage', i.stage) order by i.id)
      from zt_ideas i join zt_profiles p on p.id = i.user_id
      where i.stage <> 'nope' and not p.is_test and not exists (select 1 from zt_discord_links l where l.kind = 'idea' and l.ref_id = i.id)), '[]'),
    'new_bugs', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.subject, 'body',
        (select m.body from zt_ticket_msgs m where m.ticket_id = t.id and not m.internal and not m.system order by m.id limit 1),
        'by', coalesce(p.display_name, 'someone'), 'status', t.status) order by t.id)
      from zt_tickets t left join zt_profiles p on p.id = t.opener_id
      where t.kind = 'bug' and not coalesce(p.is_test, false) and t.created_at > (select bugs_after from zt_discord_sync_from)
        and not exists (select 1 from zt_discord_links l where l.kind = 'bug' and l.ref_id = t.id)), '[]'),
    'changed', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'id', l.ref_id, 'thread', l.thread_id, 'state', s.cur))
      from zt_discord_links l
      cross join lateral (select case when l.kind = 'idea' then (select stage from zt_ideas where id = l.ref_id)
                                      else (select status from zt_tickets where id = l.ref_id) end as cur) s
      where s.cur is distinct from l.state), '[]'));
end $$;
