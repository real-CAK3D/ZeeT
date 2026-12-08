-- 010: record who accepted which version of the Terms / Privacy Policy / Code of Conduct,
-- and let people delete their own account.
alter table public.zt_profiles add column if not exists terms_version text;
alter table public.zt_profiles add column if not exists terms_accepted_at timestamptz;
-- (not client-writable: only zt_accept_terms below sets them)

create or replace function public.zt_accept_terms(p_version text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_version !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Bad version'; end if;
  update zt_profiles set terms_version = p_version, terms_accepted_at = now() where id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

-- deleting the sign-in deletes the profile and everything that references it (on delete cascade)
create or replace function public.zt_delete_account(p_confirm text) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid(); h text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select handle into h from zt_profiles where id = me;
  if h is null or lower(trim(p_confirm)) <> h then raise exception 'Type your username exactly to confirm'; end if;
  delete from auth.users where id = me;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.zt_delete_account(text) from anon;
