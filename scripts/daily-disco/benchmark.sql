-- Disposable DD229 schema clone only. No persistent benchmark records.
\set ON_ERROR_STOP on
begin;
do $$begin
 if current_database()<>'dd229' or inet_server_addr() is not null then raise exception 'isolated socket required'; end if;
end$$;
insert into auth.users(id,is_anonymous)
select md5('bench229-'||i)::uuid,false from generate_series(1,500)i;
insert into public.profiles(user_id,username,country_code)
select id,'Player'||row_number() over(),'SE' from auth.users where id in
 (select md5('bench229-'||i)::uuid from generate_series(1,500)i) on conflict(user_id) do nothing;
insert into profile_metrics_private.earned_points(user_id,game_id,points,award_key,earned_at)
 select md5('bench229-'||i)::uuid,'tango',1,jsonb_build_array('bench',j),now()-j*interval '1 day'
 from generate_series(1,500)i cross join generate_series(0,9)j;
create temporary table timings(metric text, sample int, ms numeric);
do $$
declare t timestamptz; response jsonb; d date:=tango_private.today(); draft text; action text; r int;
begin
 select givens into strict draft from tango_private.schedule where day=d;
 for i in 1..120 loop
   perform set_config('request.jwt.claim.sub',md5('bench229-'||i)::uuid::text,true);
   for r in 0..1 loop
     t:=clock_timestamp();
     response:=public.disco_tango_write(d,r,draft,'{}',false);
     insert into timings values('save-'||r,i,extract(epoch from clock_timestamp()-t)*1000);
     assert response->>'status'='saved';
   end loop;
   foreach action in array array['week','all'] loop
     t:=clock_timestamp();
     response:=public.disco_leaderboard_page('overall',action);
     insert into timings values('overall-'||action,i,extract(epoch from clock_timestamp()-t)*1000);
     assert response->>'status'='ok';
   end loop;
 end loop;
end$$;
select metric,count(*),round(percentile_cont(.5) within group (order by ms)::numeric,3),
 round(percentile_cont(.95) within group (order by ms)::numeric,3)
 from timings where sample>20 group by metric order by metric;
rollback;
