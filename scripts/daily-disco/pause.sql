-- Operator only. Stop future awards, retain earned points, snapshots and history.
begin;
set local lock_timeout='3s';
update daily_disco_private.release set enabled=false,first_day='infinity' where singleton;
revoke execute on function public.disco_daily_customize(text[]) from authenticated;
commit;
