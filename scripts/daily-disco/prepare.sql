-- Disposable schema-only Supabase container with local puzzle fixtures. No production rows.
\set ON_ERROR_STOP on
begin;
do $$begin
 if current_database()<>'dd229' or inet_server_addr() is not null or exists(select from auth.users)
 then raise exception 'empty isolated clone required'; end if;
end$$;
set local client_min_messages=warning;
create temp table cases(game text, hard boolean, call text, primary key(game,hard));
grant select on cases to authenticated;
-- Prepare known-good client inputs as fixture owner, never expose these in production.
create function pg_temp.prepare_moves(d date) returns void language plpgsql as $$
declare s record; h boolean; src text; endpoint text; board text; n int; regions text; cmd text; mine_map text;
begin
 truncate cases;
 for s in select * from daily_disco_private.sources order by position loop
  foreach h in array array[false,true] loop
   src:=case when h then coalesce(s.hard_source,s.source) else s.source end;
   endpoint:='public.disco_'||replace(s.source,'_private','')||case when h then '_hard' else '' end;
   if s.game='minesweeper' then
     select mines into strict mine_map from minesweeper_private.puzzles where day=d and hard=h;
     cmd:=format('select %s_move(%L,$1,$2,''reveal'')',endpoint,d);
     insert into cases values (s.game,h,cmd||'|'||mine_map);
     continue;
   elsif s.game='queens-star-battle' then
     n:=case when h then 9 else 7 end;
     execute format('select regions from %I.schedule where day=$1',src) into strict regions using d-1;
     with recursive q(y,cols,seen,b) as (
       select 0,array[]::int[],array[]::text[],''::text
       union all
       select y+1,cols||x,seen||substr(regions,y*n+x+1,1),b||overlay(repeat('.',n) placing 'B' from x+1)
       from q cross join generate_series(0,n-1)x
       where y<n and not x=any(cols) and (y=0 or abs(cols[y]-x)>1)
          and not substr(regions,y*n+x+1,1)=any(seen)
     ) select b into strict board from q where y=n limit 1;
   elsif s.game='tango' then
     execute format('select solution from %I.schedule where day=$1',src) into strict board using d;
   elsif s.game like '%sudoku-daily' then
     execute format('select solution from %I.puzzles where week=$1 and hard=$2',src) into strict board using d,h;
     insert into cases values(s.game,h,format('select %s_write(%L,%L,array_fill(0,array[81]),$1,$2)',endpoint,d,board));
     continue;
   else
     execute format('select solution from %I.puzzles where day=$1 and hard=$2',src) into strict board using d,h;
   end if;
   insert into cases values(s.game,h,format('select %s_write(%L,$1,%L,''{}'',$2)',endpoint,d-case when s.game='queens-star-battle' then 1 else 0 end,board));
  end loop;
 end loop;
end$$;
create function pg_temp.play(g text,h boolean) returns void language plpgsql as $$
declare cmd text; res jsonb; rev int:=0; m text;
begin
 select call into strict cmd from cases where game=g and hard=h;
 if g='minesweeper' then
   m:=split_part(cmd,'|',2);
   for i in 1..length(m) loop
     if substr(m,i,1)='1' then continue; end if;
     execute split_part(cmd,'|',1) into res using rev,i-1;
     exit when res->>'status'='solved';
     rev:=(res->>'revision')::int;
   end loop;
 else
   execute cmd into res using 0,false;
   assert res->>'status'='saved',g||' draft '||coalesce(res->>'status','null');
   execute cmd into res using 1,true;
 end if;
 assert res->>'status' in ('won','solved'),g||' submission';
end$$;
