-- v0.30: today's quote and joke (filled by the zt-daily edge function, read by signed-in users)
create table if not exists public.zt_daily (
  day date primary key,
  quote text check (char_length(quote) <= 220),
  author text check (char_length(author) <= 60),
  joke text check (char_length(joke) <= 220),
  fetched_at timestamptz not null default now()
);
alter table public.zt_daily enable row level security;
drop policy if exists zt_daily_read on public.zt_daily;
create policy zt_daily_read on public.zt_daily for select to authenticated using (true);
