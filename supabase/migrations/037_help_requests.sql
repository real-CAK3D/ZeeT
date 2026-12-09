-- Landing-page "Need a hand?" requests (no account needed) become creator-only tickets (tier 100)
-- in Admin → Tickets. 3 an hour per network, 60 an hour in total.
create table if not exists public.zt_help_limits (ip_hash text not null, at timestamptz not null default now());
create index if not exists zt_help_limits_i on public.zt_help_limits (ip_hash, at);
alter table public.zt_help_limits enable row level security;

create or replace function public.zt_help_request(p_kind text, p_handle text, p_contact text, p_message text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare ip text := coalesce(split_part(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', ',', 1), 'none');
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
grant execute on function public.zt_help_request(text, text, text, text) to anon, authenticated;
