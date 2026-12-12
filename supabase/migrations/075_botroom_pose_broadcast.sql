-- First person in Bot Rooms: let people in the room (the host and their gang) send broadcast messages on the room
-- topic too, not just presence. Used only for where each bot stands and looks (x, z, yaw, pitch); nothing is stored.
alter policy zt_rt_write on realtime.messages with check (
  (((zt_topic_rank(realtime.topic()) > 0) and (coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> all (array['ban'::text, 'timeout'::text])))
   or ((realtime.topic() ~~ 'zt-user-%'::text) and zt_can_ping(realtime.topic()))
   or ((realtime.topic() = 'zt-lobby'::text) and (coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> 'ban'::text))
   or (zt_botroom_topic_ok(realtime.topic()) and realtime.messages.extension in ('presence', 'broadcast')
       and (coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> all (array['ban'::text, 'timeout'::text])))));
