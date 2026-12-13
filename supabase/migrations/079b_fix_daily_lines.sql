-- Fix for 071: zt_daily already existed (each user's daily activity stats), so 071 didn't make a quote table and
-- instead swapped the owner-only read rule for "anyone signed in". Put the owner-only rule back and give
-- the daily quote and joke their own table.
drop policy if exists zt_daily_read on public.zt_daily;
create policy zt_daily_read on public.zt_daily for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.zt_daily_lines (
  day date primary key,
  quote text check (char_length(quote) <= 220),
  author text check (char_length(author) <= 60),
  joke text check (char_length(joke) <= 220),
  fetched_at timestamptz not null default now()
);
alter table public.zt_daily_lines enable row level security;
drop policy if exists zt_daily_lines_read on public.zt_daily_lines;
create policy zt_daily_lines_read on public.zt_daily_lines for select to authenticated using (true);
grant select on public.zt_daily_lines to authenticated;
