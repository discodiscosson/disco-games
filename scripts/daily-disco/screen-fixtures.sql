\ir prepare.sql
select pg_temp.prepare_moves(akari_private.day_of(now()));
insert into auth.users(id,is_anonymous)
 values('00000000-0000-0000-0000-000000000229',false),('00000000-0000-0000-0000-000000000230',false);
create temp table screens(label text,data jsonb);
grant insert on screens to authenticated;
set local role authenticated;
do $$
declare h boolean; g text;
begin
 foreach h in array array[false,true] loop
   perform set_config('request.jwt.claim.sub',case when h then '00000000-0000-0000-0000-000000000230'
     else '00000000-0000-0000-0000-000000000229' end,true);
   for g in select game from cases where hard=h and game not like '%sudoku-daily' loop
     perform pg_temp.play(g,h);
   end loop;
   insert into screens values(case when h then 'hard' else 'normal' end,public.disco_mumla_snapshot()->'daily_disco');
 end loop;
 for g in select game from cases where not hard and game not like '%sudoku-daily' loop
   perform pg_temp.play(g,false);
 end loop;
 insert into screens values('perfect',public.disco_mumla_snapshot()->'daily_disco');
end$$;
reset role;
select jsonb_object_agg(label,data) from screens;
rollback;
