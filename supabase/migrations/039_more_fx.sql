-- v0.15 swag drop: profile effects (new slot), more card FX, animated frames and titles.
alter table public.zt_shop_items drop constraint if exists zt_shop_items_slot_check;
alter table public.zt_shop_items add constraint zt_shop_items_slot_check check (slot = any (array['frame','avatar_fx','name_color','name_fx','title','card_fx','entrance','bubble','header_fx','holo_fx','profile_fx']));
insert into public.zt_shop_items (id, slot, name, price, tier) values
('fr_ripple','frame','Ripple',40000,'rare'),
('fr_vapor','frame','Vaporwave',85000,'epic'),
('fr_orbit','frame','Orbit',90000,'epic'),
('fr_glitch','frame','Glitch ring',95000,'epic'),
('fr_comet','frame','Comet',110000,'epic'),
('fr_halo','frame','Halo',220000,'legendary'),
('fr_void','frame','Black hole',900000,'mythic'),
('cf_bubbles','card_fx','Bubbles',45000,'rare'),
('cf_lava','card_fx','Lava lamp',50000,'rare'),
('cf_ocean','card_fx','Deep ocean',55000,'rare'),
('cf_fireflies','card_fx','Fireflies',90000,'epic'),
('cf_synth','card_fx','Synthwave',100000,'epic'),
('cf_glitch','card_fx','Glitch',110000,'epic'),
('cf_storm','card_fx','Thunderstorm',220000,'legendary'),
('cf_vortex','card_fx','Vortex',260000,'legendary'),
('pf_confetti','profile_fx','Confetti pop',50000,'rare'),
('pf_hearts','profile_fx','Heart burst',50000,'rare'),
('pf_petals','profile_fx','Petal storm',110000,'epic'),
('pf_lightning','profile_fx','Lightning strike',120000,'epic'),
('pf_stars','profile_fx','Shooting stars',130000,'epic'),
('pf_glitch','profile_fx','System glitch',240000,'legendary'),
('pf_flames','profile_fx','Flame wall',250000,'legendary'),
('pf_portal','profile_fx','Portal',900000,'mythic'),
('ti_npc','title','🤖 NPC',10000,'common'),
('ti_rizz','title','😏 Rizz God',40000,'rare'),
('ti_sigma','title','🐺 Sigma',40000,'rare'),
('ti_aura_farmer','title','🌾 Aura Farmer',120000,'epic'),
('ti_lowkey','title','🤫 Lowkey Legend',120000,'epic'),
('ti_final_boss','title','👹 Final Boss',300000,'legendary')
on conflict (id) do nothing;
