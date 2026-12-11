-- 053: sign-up was failing. zt_beta_welcome awards 'beta-pioneer' with via = 'beta', which the check didn't allow,
-- so the whole profile insert rolled back ("new row ... violates check constraint zt_user_badges_via_check").
alter table public.zt_user_badges drop constraint if exists zt_user_badges_via_check;
alter table public.zt_user_badges add constraint zt_user_badges_via_check check (via = any (array['vote','staff','auto','trade','idea','beta']));
