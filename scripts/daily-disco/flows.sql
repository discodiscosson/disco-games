\ir prepare.sql
select pg_temp.prepare_moves(akari_private.day_of(now()));
insert into auth.users(id,is_anonymous)
 values('00000000-0000-0000-0000-000000000229',true),('00000000-0000-0000-0000-000000000230',false);
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000229';
set local role authenticated;
do $$
declare g text; h boolean; s jsonb;
begin
 foreach h in array array[true,false] loop
   for g in select game from cases where hard=h order by game loop
     perform pg_temp.play(g,h);
   end loop;
   s:=public.disco_mumla_snapshot()->'daily_disco';
   assert s#>>'{stats,points}'=case when h then '1' else '2' end;
   assert (s->>'locked')::bool;
 end loop;
 assert public.disco_leaderboard_page('daily-disco')->>'total'='0';
end$$;
reset role;
do $$begin
 assert (select count(*) from profile_metrics_private.earned_points where game_id<>'daily-disco')=18;
 assert (select count(*) from profile_metrics_private.earned_points where game_id='daily-disco')=2;
end$$;
update auth.users set is_anonymous=false where id=auth.uid();
insert into public.profiles(user_id,username,country_code) values(auth.uid(),'Test229','SE') on conflict(user_id) do nothing;
set local role authenticated;
do $$declare p text;begin
 foreach p in array array['all','day','week','month'] loop
   assert public.disco_leaderboard_page('daily-disco',p)#>>'{me,score}'='2',p;
 end loop;
 assert public.disco_leaderboard_page('overall')#>>'{me,score}'='20';
 assert public.disco_public_player_card(md5('disco-public-profile-v1:'||auth.uid()::text))->'games'
   @> '[{"game_id":"daily-disco","completed":2,"rank":1}]';
 assert public.disco_overall_leaderboard(1)#>>'{me,score}'='20';
 assert public.disco_mumla_snapshot()#>>'{daily_disco,stats,perfects}'='1';
end$$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000230';
do $$begin
 assert public.disco_mumla_snapshot()#>>'{daily_disco,stats,points}'='0';
 assert public.disco_daily_customize(array['tango','zip','minesweeper','sudoku-daily','killer-sudoku-daily','hashi','akari'])->>'locked'='false';
end$$;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000229';
select public.delete_my_account();
reset role;
do $$begin
 assert not exists(select from daily_disco_private.rounds where user_id=auth.uid());
 assert not exists(select from daily_disco_private.preferences where user_id=auth.uid());
 assert not exists(select from profile_metrics_private.earned_points where user_id=auth.uid());
 assert exists(select from daily_disco_private.preferences where user_id='00000000-0000-0000-0000-000000000230');
end$$;
rollback;
