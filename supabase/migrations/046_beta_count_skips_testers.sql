-- The private-beta spot count skips staff accounts: Creators, and accounts tagged Tester
-- (the owner's own "Beta" normal-user account for trying the app as a regular member).
create or replace function public.zt_beta_testers() returns bigint
language sql stable security definer set search_path to 'public' as $$
  select count(*) from zt_profiles p
  where not p.is_test and not (coalesce(p.roles, '{}') && array['creator', 'tester'])
$$;
