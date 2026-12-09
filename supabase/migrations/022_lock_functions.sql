-- Lock down ZeeT's SECURITY DEFINER functions.
-- Every ZeeT user has a session (guest accounts are anonymous *sign-ins*, which
-- use the `authenticated` role), so nothing needs the `anon` role except the
-- username -> login lookup. zt_build_transcript also skipped its permission
-- check when auth.uid() was null, i.e. for signed-out callers.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname,
           format_type(p.prorettype, null) = 'trigger' as is_trig,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_x
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'zt\_%' and p.prosecdef
  loop
    -- keep signed-in access explicit before dropping the PUBLIC grant
    if f.auth_x and not f.is_trig then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.is_trig then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;

-- sign-in by username happens before there is a session
grant execute on function public.zt_login_email(text) to anon;

-- fixed search_path on the two flagged functions
alter function public.zt_daily_reward_ladder() set search_path = public;
do $$ begin
  if exists (select 1 from pg_proc where proname = 'zt_log_body') then
    execute (select format('alter function %s set search_path = public', oid::regprocedure) from pg_proc where proname = 'zt_log_body' limit 1);
  end if;
end $$;
