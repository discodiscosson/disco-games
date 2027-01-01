-- Owner only, after release approval. Schedule for the next Stockholm midnight.
begin;
set local lock_timeout='3s';
do $$
begin
 if (select count(*) from daily_disco_private.originals)<>7
   or exists(select from daily_disco_private.originals where pg_get_functiondef(signature)<>installed)
   or exists(select from daily_disco_private.release where enabled)
   or not exists(select from daily_disco_private.release)
   or exists(
     select from (select source from daily_disco_private.sources union all
       select hard_source from daily_disco_private.sources where hard_source is not null) refs
     where not exists(select from pg_trigger where tgrelid=format('%I.plays',refs.source)::regclass
       and tgname='daily_disco' and tgenabled='O' and tgfoid='daily_disco_private.observe()'::regprocedure)
   ) then raise exception 'Unexpected deployment state. Inspect before scheduling'; end if;
end$$;
grant execute on function public.disco_daily_customize(text[]) to authenticated;
update daily_disco_private.release set first_day=akari_private.day_of(clock_timestamp())+1,enabled=true
where singleton returning first_day,enabled;
commit;
