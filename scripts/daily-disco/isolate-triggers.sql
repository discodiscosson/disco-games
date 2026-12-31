-- Emergency fallback if the save path itself is failing. Run after pause.sql.
begin;
set local lock_timeout='3s';
do $$
declare src name;
begin
 if exists(select from daily_disco_private.release where enabled) then
   raise exception 'Pause awards before disabling the triggers';
 end if;
 for src in select source from daily_disco_private.sources union all
            select hard_source from daily_disco_private.sources where hard_source is not null loop
   execute format('alter table %I.plays disable trigger daily_disco',src);
 end loop;
end$$;
commit;
