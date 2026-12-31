\ir prepare.sql
select pg_temp.prepare_moves(akari_private.day_of(now()));
insert into auth.users(id,is_anonymous)
 values('00000000-0000-0000-0000-000000000229',true);
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000229';
update daily_disco_private.release set enabled=false;
set local role authenticated;
select pg_temp.play('sudoku-daily',true);
reset role;
do $$begin
 assert not exists(select from daily_disco_private.rounds);
 assert (select count(*) from profile_metrics_private.earned_points where game_id='sudoku-daily')=1;
 assert not has_function_privilege('anon','public.disco_daily_customize(text[])','execute');
 assert not has_function_privilege('authenticated','daily_disco_private.observe()','execute');
 assert not has_schema_privilege('authenticated','daily_disco_private','usage');
 assert not has_any_column_privilege('authenticated','profile_metrics_private.earned_points','insert,update');
end$$;
update daily_disco_private.release set enabled=true,first_day=akari_private.day_of(now());
set local role authenticated;
do $$
declare c record; res jsonb; m text; ids text[]:=array['tango','zip','minesweeper','queens-star-battle','hashi','skyscrapers','akari'];
begin
 begin perform public.disco_daily_customize(ids[1:6]); raise exception 'six accepted'; exception when invalid_parameter_value then null;end;
 begin perform public.disco_daily_customize(ids||array['killer-sudoku-daily']); raise exception 'eight accepted'; exception when invalid_parameter_value then null;end;
 begin perform public.disco_daily_customize(ids[1:6]||array['tango']); raise exception 'duplicate accepted'; exception when invalid_parameter_value then null;end;
 begin perform public.disco_daily_customize(ids[1:6]||array['mumla']); raise exception 'single-mode accepted'; exception when invalid_parameter_value then null;end;
 begin insert into profile_metrics_private.earned_points default values; raise exception 'ledger writable'; exception when insufficient_privilege then null; end;
 begin update daily_disco_private.preferences set games=null; raise exception 'preferences writable'; exception when insufficient_privilege then null; end;
 for c in select * from cases where game='minesweeper' loop
   m:=split_part(c.call,'|',2);
   execute split_part(c.call,'|',1) into res using 0,strpos(m,'1')-1;
   assert res->>'status'='lost';
 end loop;
 res:=public.disco_daily_customize(ids[1:2]||ids[4:7]||array['sudoku-daily']);
 assert res->'games'=to_jsonb(ids) and res->'games'<>res->'next';
 assert public.disco_queens_write((now() at time zone 'Europe/Stockholm')::date-1,0,repeat('.',49),'{}',true)->>'status'='invalid';
 assert public.disco_queens_hard_write((now() at time zone 'Europe/Stockholm')::date-1,0,repeat('.',81),'{}',true)->>'status'='invalid';
 for c in select * from cases where game not in ('queens-star-battle','minesweeper','sudoku-daily') loop
   perform pg_temp.play(c.game,c.hard);
   execute c.call into res using 1,true;
 end loop;
 res:=public.disco_mumla_snapshot()->'daily_disco';
 assert res#>>'{stats,points}'='0';
 assert jsonb_array_length(res->'normal')=5 and jsonb_array_length(res->'hard')=5;
end$$;
reset role;
do $$begin
 assert not exists(select from profile_metrics_private.earned_points where game_id='daily-disco');
 assert (select count(*) from profile_metrics_private.earned_points)=13;
end$$;
set local request.jwt.claim.sub='';
set local role anon;
do $$begin
 assert (public.disco_mumla_snapshot()->>'daily_disco') is null;
 begin perform public.disco_daily_customize('{}');raise exception 'anonymous RPC allowed';exception when insufficient_privilege then null;end;
end$$;
rollback;
