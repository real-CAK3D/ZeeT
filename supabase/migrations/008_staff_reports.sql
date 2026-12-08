-- 008: moderators (and up) can clear reports they've handled.
drop policy if exists zt_reports_staff_del on public.zt_reports;
create policy zt_reports_staff_del on public.zt_reports for delete to authenticated using (public.zt_my_app_rank() >= 3);
grant delete on public.zt_reports to authenticated;
