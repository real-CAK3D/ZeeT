-- 041: fixes from the full-app review.

-- Ghost mode: the heartbeat no longer advertises a fresh last_seen while you're invisible.
create or replace function public.zt_heartbeat()
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d date := (now() at time zone 'utc')::date;
begin
  if me is null then return; end if;
  insert into zt_activity (user_id, day, minutes, last_ping) values (me, d, 0, now())
  on conflict (user_id, day) do update set
    minutes = case when zt_activity.last_ping is null or now() - zt_activity.last_ping >= interval '4 minutes'
                   then least(zt_activity.minutes + 5, 1440) else zt_activity.minutes end,
    last_ping = case when zt_activity.last_ping is null or now() - zt_activity.last_ping >= interval '4 minutes'
                     then now() else zt_activity.last_ping end;
  update zt_profiles set last_seen = now() where id = me and not coalesce(ghost, false);
end $$;

-- Private beta: sign-ups take turns, so two at once can't both squeeze past the cap.
create or replace function public.zt_beta_gate()
returns trigger language plpgsql security definer set search_path = public as $$
declare st jsonb;
begin
  if exists (select 1 from zt_beta_passes where user_id = new.id) then
    new.is_test := true;
    return new;
  end if;
  new.is_test := false;
  perform pg_advisory_xact_lock(hashtext('zt_beta_gate'));
  st := zt_beta_status();
  if coalesce((st->>'beta')::boolean, false) and not coalesce((st->>'open')::boolean, true) then
    raise exception 'ZeeT is in a private beta and it''s full right now. It opens to everyone soon!' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.zt_beta_gate() from public, anon, authenticated;

-- Private beta: saving settings can't wipe the countdown start, and lowering the cap to
-- (or below) the current tester count starts the countdown right away.
create or replace function public.zt_beta_config_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((new.data->'beta'->>'on')::boolean, false) then
    if new.data->'beta'->>'filled_at' is null and old.data->'beta'->>'filled_at' is not null
       and coalesce((old.data->'beta'->>'on')::boolean, false) then
      new.data := jsonb_set(new.data, '{beta,filled_at}', old.data->'beta'->'filled_at');
    end if;
    if new.data->'beta'->>'filled_at' is null and zt_beta_testers() >= coalesce((new.data->'beta'->>'cap')::int, 5) then
      new.data := jsonb_set(new.data, '{beta,filled_at}', to_jsonb(now()));
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.zt_beta_config_guard() from public, anon, authenticated;
drop trigger if exists zt_beta_config_guard on public.zt_app_config;
create trigger zt_beta_config_guard before update on public.zt_app_config for each row execute function public.zt_beta_config_guard();

-- Landing help: rate-limit by an address the caller can't fake.
create or replace function public.zt_help_request(p_kind text, p_handle text, p_contact text, p_message text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare hd jsonb := coalesce(current_setting('request.headers', true)::jsonb, '{}');
        -- cf-connecting-ip is set by the edge and can't be faked by the caller (x-forwarded-for's first entry can)
        ip text := coalesce(hd->>'cf-connecting-ip', hd->>'x-real-ip', trim(split_part(hd->>'x-forwarded-for', ',', -1)), 'none');
        h text := encode(digest(ip || 'zeet-help', 'sha256'), 'hex');
        k text := case p_kind when 'bug' then 'bug' when 'question' then 'other' when 'other' then 'other' else 'help' end;
        label text := case p_kind when 'login' then 'Can''t get into account' when 'invite' then 'Invite / joining' when 'bug' then 'Something broke'
                                  when 'question' then 'Question' else 'Other' end;
        who text := nullif(left(trim(coalesce(p_handle, '')), 40), '');
        tid bigint;
begin
  if (select count(*) from zt_help_limits where ip_hash = h and at > now() - interval '1 hour') >= 3
     or (select count(*) from zt_help_limits where at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'reason', 'Too many requests. Try again in an hour');
  end if;
  if char_length(trim(coalesce(p_message, ''))) < 3 then return jsonb_build_object('ok', false, 'reason', 'Tell us a bit more'); end if;
  insert into zt_help_limits (ip_hash) values (h);
  insert into zt_tickets (kind, subject, tier, opener_id, opener_name, evidence)
    values (k, left('Website: ' || label || coalesce(' (@' || who || ')', ''), 120), 100, null,
            'Website visitor' || coalesce(' @' || who, ''),
            jsonb_build_object('source', 'landing', 'contact', nullif(left(trim(coalesce(p_contact, '')), 120), ''), 'username', who))
    returning id into tid;
  insert into zt_ticket_msgs (ticket_id, author_id, author_name, body)
    values (tid, null, 'Website visitor', left(trim(p_message), 3900) || case when nullif(trim(coalesce(p_contact, '')), '') is not null then E'\n\nContact: ' || left(trim(p_contact), 120) else E'\n\n(No contact left)' end);
  return jsonb_build_object('ok', true);
end $$;
