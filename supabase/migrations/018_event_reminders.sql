-- v0.10: push reminders ~10 minutes before a room's scheduled event, to members who
-- didn't answer "no" (and turned on event alerts on that device).
alter table public.zt_push_out drop constraint if exists zt_push_out_kind_check;
alter table public.zt_push_out add constraint zt_push_out_kind_check check (kind in ('dm', 'call', 'event'));
alter table public.zt_push_subs add column if not exists events boolean not null default true;
alter table public.zt_events add column if not exists reminded boolean not null default false;

create or replace function public.zt_event_reminders() returns void language plpgsql security definer set search_path = public as $$
declare e record; m record;
begin
  for e in select ev.*, r.name room_name, r.code from zt_events ev join zt_rooms r on r.id = ev.room_id
           where not ev.reminded and ev.starts_at between now() and now() + interval '15 minutes' loop
    update zt_events set reminded = true where id = e.id;
    for m in select rm.user_id from zt_room_members rm
             where rm.room_id = e.room_id and not rm.banned
               and not exists (select 1 from zt_rsvps v where v.event_id = e.id and v.user_id = rm.user_id and v.answer = 'no') loop
      perform zt_queue_push(m.user_id, 'event', '⏰ ' || e.title,
        'Starts ' || to_char(e.starts_at - now(), 'FMMI') || ' min from now in ' || e.room_name, 'event-' || e.id, '/?join=' || e.code);
    end loop;
  end loop;
end $$;
revoke all on function public.zt_event_reminders() from public, anon, authenticated;
select cron.schedule('zt-event-reminders', '*/5 * * * *', $$select public.zt_event_reminders()$$);
