-- Zayne gets Creator directly; both creator codes are marked used so nobody else can redeem them.
insert into zt_role_members (user_id, role_id)
select '1a4370ed-a046-4458-94e6-cb79553d7589', id from zt_roles where key = 'creator'
on conflict do nothing;
update zt_role_codes set used_by = '1a4370ed-a046-4458-94e6-cb79553d7589', used_at = now() where note = 'for Zayne' and used_by is null;
update zt_role_codes set used_by = '3903bdea-2940-47e5-b3c8-a744bfc9191f', used_at = now() where note = 'for CAK3D' and used_by is null;
