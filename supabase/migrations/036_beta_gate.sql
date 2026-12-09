-- Private beta: the first N testers (default 5, not counting creators) get Beta Tester + Day One.
-- Once it's full the clock starts; after D days (default 5) the beta ends and anyone can join.
-- While it's full, new accounts are refused. Settings live in zt_app_config.data.beta.
-- The test-script pass is stored only as a sha256 hash in zt_beta_secret (code in G:/ZeeT-work/beta-pass.txt).
update zt_badges set name = 'Beta Tester', description = 'One of the first testers of ZeeT, in the private beta' where key = 'beta-pioneer';
update zt_app_config set data = jsonb_set(data, '{beta}', coalesce(data->'beta', '{"on": true, "cap": 5, "days": 5, "filled_at": null}'::jsonb));

create table if not exists public.zt_beta_secret (hash text not null);
alter table public.zt_beta_secret enable row level security;
create table if not exists public.zt_beta_passes (user_id uuid primary key, at timestamptz not null default now());
alter table public.zt_beta_passes enable row level security;
alter table public.zt_profiles add column if not exists is_test boolean not null default false;

create or replace function public.zt_beta_pass(p_code text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null or not exists (select 1 from zt_beta_secret where hash = encode(digest(p_code, 'sha256'), 'hex')) then return false; end if;
  insert into zt_beta_passes (user_id) values (auth.uid()) on conflict do nothing;
  return true;
end $$;

create or replace function public.zt_beta_testers()
returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from zt_profiles p where not p.is_test and not ('creator' = any(coalesce(p.roles, '{}')))
$$;

create or replace function public.zt_beta_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b jsonb := (select data->'beta' from zt_app_config limit 1); n bigint; ends timestamptz;
begin
  if b is null or not coalesce((b->>'on')::boolean, false) then return jsonb_build_object('beta', false, 'open', true); end if;
  ends := (b->>'filled_at')::timestamptz + make_interval(days => coalesce((b->>'days')::int, 5));
  if ends is not null and now() >= ends then return jsonb_build_object('beta', false, 'open', true, 'ended', ends); end if;
  n := zt_beta_testers();
  return jsonb_build_object('beta', true, 'open', n < coalesce((b->>'cap')::int, 5), 'testers', n, 'cap', coalesce((b->>'cap')::int, 5),
    'days', coalesce((b->>'days')::int, 5), 'filled_at', b->>'filled_at', 'ends', ends);
end $$;
grant execute on function public.zt_beta_status() to anon, authenticated;
revoke execute on function public.zt_beta_pass(text) from public, anon;
grant execute on function public.zt_beta_pass(text) to authenticated;
revoke execute on function public.zt_beta_testers() from public, anon, authenticated;

create or replace function public.zt_beta_gate()
returns trigger language plpgsql security definer set search_path = public as $$
declare st jsonb;
begin
  if exists (select 1 from zt_beta_passes where user_id = new.id) then
    new.is_test := true;
    return new;
  end if;
  new.is_test := false;
  st := zt_beta_status();
  if coalesce((st->>'beta')::boolean, false) and not coalesce((st->>'open')::boolean, true) then
    raise exception 'ZeeT is in a private beta and it''s full right now. It opens to everyone soon!' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists zt_beta_gate on public.zt_profiles;
create trigger zt_beta_gate before insert on public.zt_profiles for each row execute function public.zt_beta_gate();

create or replace function public.zt_beta_welcome()
returns trigger language plpgsql security definer set search_path = public as $$
declare st jsonb := zt_beta_status();
begin
  if new.is_test or not coalesce((st->>'beta')::boolean, false) then return new; end if;
  perform zt_award_badge(new.id, 'beta-pioneer', 'beta', null);
  perform zt_award_badge(new.id, 'day-one', 'beta', null);
  if zt_beta_testers() >= coalesce((st->>'cap')::int, 5) and st->>'filled_at' is null then
    update zt_app_config set data = jsonb_set(data, '{beta,filled_at}', to_jsonb(now()));
  end if;
  return new;
end $$;
drop trigger if exists zt_beta_welcome on public.zt_profiles;
create trigger zt_beta_welcome after insert on public.zt_profiles for each row execute function public.zt_beta_welcome();
revoke execute on function public.zt_beta_gate() from public, anon, authenticated;
revoke execute on function public.zt_beta_welcome() from public, anon, authenticated;
