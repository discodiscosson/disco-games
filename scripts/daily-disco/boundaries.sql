\ir prepare.sql
-- Clock substitution lives only in this rolled-back, empty database transaction.
set local role postgres;
do $$
declare fn record; src text;
begin
 for fn in
   select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where p.prokind='f' and (
     (nspname='public' and proname ~ '^disco_((queens|tango)(_hard)?_write|leaderboard_page|profile_activity)$')
     or (nspname in ('akari_private','hashi_private','skyscrapers_private','zip_private','minesweeper_private',
                   'queens_private','tango_private','killer_daily_private','sudoku_daily_private','daily_disco_private')
         and proname in ('today','write','move','save','observe','status')))
 loop
   src:=regexp_replace(pg_get_functiondef(fn.oid),
     '\mcurrent_timestamp\M',
     '(current_setting(''dd229.instant'')::timestamptz)','gi');
   src:=regexp_replace(src,'\m(clock_timestamp|statement_timestamp|now)\(\)',
     '(current_setting(''dd229.instant'')::timestamptz)','gi');
   execute src;
 end loop;
end$$;
reset role;
update daily_disco_private.release set enabled=true,first_day='2026-12-28';
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000229';
insert into auth.users(id,is_anonymous) values(auth.uid(),false);
do $$
declare d date; g text; h boolean; got int; expected int; i int:=0; instant timestamptz;
begin
 foreach d in array array['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03',
    '2027-01-04','2027-03-27','2027-03-28','2027-03-29','2027-10-30','2027-10-31','2027-11-01']::date[] loop
   perform pg_temp.prepare_moves(d);
   foreach h in array array[false,true] loop
     instant:=(d+time '00:01') at time zone 'Europe/Stockholm';
     if h and d in ('2027-03-28','2027-10-31') then instant:=instant+interval '3 hours'; end if;
     perform set_config('dd229.instant',instant::text,true);
     set local role authenticated;
     for g in select game from cases where hard=h and game not like '%sudoku-daily' loop
       perform pg_temp.play(g,h);
     end loop;
     i:=i+1;
     assert (public.disco_leaderboard_page('daily-disco','day')#>>'{me,score}')::int=case when h then 2 else 1 end;
     got:=(public.disco_leaderboard_page('daily-disco','week')#>>'{me,score}')::int;
     reset role;
     select count(*) into expected from profile_metrics_private.earned_points
      where game_id='daily-disco' and (award_key->>0)::date between date_trunc('week',d::timestamp)::date and d;
     assert got=expected and got<=14,format('%s week %s expected %s',d,got,expected);
     assert (select count(*) from profile_metrics_private.earned_points where game_id='daily-disco')=i;
     if d='2027-01-03' and h then assert got=14; end if;
     if d='2027-01-04' and not h then assert got=1; end if;
   end loop;
 end loop;
end$$;
select 'Day, week, year and both DST transitions PASS',count(*) from profile_metrics_private.earned_points where game_id='daily-disco';
rollback;
