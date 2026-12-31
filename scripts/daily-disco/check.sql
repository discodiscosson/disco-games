-- Disposable fixture only. auth.uid() must use test.uid. Never run on a hosted project.
begin;
set local test.uid='00000000-0000-0000-0000-000000000001';
do $$begin
 if auth.uid() is distinct from current_setting('test.uid')::uuid or current_database() not like 'ddtest_%'
 then raise exception 'isolated fixture required'; end if;
end$$;
insert into auth.users(id) values(auth.uid()),('00000000-0000-0000-0000-000000000002');
insert into public.profiles values(auth.uid(),'Fixture','SE');
insert into tango_private.scores(user_id,score) values(auth.uid(),9);
insert into profile_metrics_private.earned_points values(auth.uid(),'tango','[1]',9,now());
create function pg_temp.move(i int,hard boolean default false,won boolean default true,lost boolean default false) returns void language plpgsql as $$
declare src text;
begin
 select case when hard then coalesce(hard_source,source) else source end into strict src
 from daily_disco_private.sources where position=i;
 execute format('insert into %I.plays values(auth.uid(),akari_private.day_of(now())-$4,$1,$2,$3)',src)
 using hard,case when won then now() end,case when lost then now() end,case when i=4 then 1 else 0 end;
end$$;
do $$
declare
 ids text[]:=daily_disco_private.defaults();
 alt text[]:=ids[1:5]||array['sudoku-daily','killer-sudoku-daily'];
 d date:=akari_private.day_of(now());
 bad text[]; s jsonb; period text;
begin
 assert ids=array['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari'];
 assert daily_disco_private.status()->'games'=to_jsonb(ids);
 perform pg_temp.move(1);
 assert not exists(select from daily_disco_private.rounds);
 update daily_disco_private.release set enabled=true,first_day=d;
 foreach bad slice 1 in array array[ids[1:6]||'{"zip"}',ids[1:6]||'{"mumla"}',ids[1:6]||'{"daily-flags"}',ids[1:6]||'{NULL}'] loop
  begin perform public.disco_daily_customize(bad); raise exception 'invalid selection'; exception when invalid_parameter_value then null;end;
 end loop;
 begin perform public.disco_daily_customize(ids[1:6]);raise exception 'six';exception when invalid_parameter_value then null;end;
 begin perform public.disco_daily_customize(ids||array['sudoku-daily']);raise exception 'eight';exception when invalid_parameter_value then null;end;
 assert not has_function_privilege('anon','public.disco_daily_customize(text[])','execute');
 assert not has_schema_privilege('authenticated','daily_disco_private','usage');
 assert not has_table_privilege('authenticated','profile_metrics_private.earned_points','insert,update');
 assert public.disco_daily_customize(alt)->'games'=to_jsonb(alt);
 assert daily_disco_private.status()->'games'=to_jsonb(alt);
 perform public.disco_daily_customize(ids);
 perform pg_temp.move(3,false,false,true);
 perform pg_temp.move(2,false,false);
 assert public.disco_daily_customize(alt)->'games'=to_jsonb(ids);
 assert daily_disco_private.status()->'next'=to_jsonb(alt);
 for i in 1..7 loop if i<>3 then perform pg_temp.move(i);end if;end loop;
 perform pg_temp.move(8);
 assert not exists(select from daily_disco_private.scores);
 for i in 1..7 loop perform pg_temp.move(i,true);end loop;
 assert (select score from daily_disco_private.scores)=1;
 assert daily_disco_private.status()#>>'{stats,normals}'='0';
 assert daily_disco_private.status()#>>'{stats,hards}'='1';
 assert (select points from disco_boards_private.overall_totals(null))=10;
 assert (public.disco_leaderboard_page('daily-disco')#>>'{me,score}')::int=1;
 assert (public.disco_leaderboard_page('overall')#>>'{me,score}')::int=10;
 if d=(now() at time zone 'UTC')::date then
   foreach period in array array['day','week','month'] loop
     assert (public.disco_leaderboard_page('daily-disco',period)#>>'{me,score}')::int=1;
     assert (public.disco_leaderboard_page('overall',period)#>>'{me,score}')::int=10;
   end loop;
   assert (public.disco_profile_activity()->'daily_points'->>d::text)::int=10;
   assert public.disco_profile_day_games(d)->'games' @> '[{"game_id":"daily-disco","points":1}]';
 end if;
 assert (select score from tango_private.scores)=9;
 perform set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
 assert daily_disco_private.status()->'games'=to_jsonb(ids);
 perform public.disco_daily_customize(alt);
 for i in 1..9 loop if i not in (6,7,9) then perform pg_temp.move(i);end if;end loop;
 assert not exists(select from daily_disco_private.scores where user_id=auth.uid());
 perform pg_temp.move(9);
 assert (select score from daily_disco_private.scores where user_id=auth.uid())=1;
 for i in 1..9 loop perform pg_temp.move(i,true);perform pg_temp.move(i);end loop;
 assert (select score from daily_disco_private.scores where user_id=auth.uid())=2;
 assert daily_disco_private.status()#>>'{stats,perfects}'='1';
 insert into daily_disco_private.rounds select auth.uid(),d-i,ids,ids,ids from generate_series(1,6)i;
 s:=daily_disco_private.status();
 assert s#>>'{stats,perfectCurrent}'='7' and s#>>'{stats,best}'='7';
 assert s#>'{history,1,games}'=to_jsonb(ids);
 assert akari_private.day_of('2027-01-03 23:00Z')='2027-01-04';
 assert akari_private.day_of('2027-07-04 21:59Z')='2027-07-04';
 assert akari_private.day_of('2027-07-04 22:00Z')='2027-07-05';
end$$;
set local role authenticated;
do $$begin
 begin update daily_disco_private.preferences set games=null; raise exception 'unexpected access';
 exception when insufficient_privilege then null; end;
 begin insert into profile_metrics_private.earned_points default values;raise exception 'unexpected award';
 exception when insufficient_privilege then null;end;
end$$;
rollback;
