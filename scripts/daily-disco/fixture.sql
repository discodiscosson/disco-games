do $$begin if current_database() not like 'ddtest_%' or inet_server_addr() is not null then raise exception 'isolated socket required'; end if; end$$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table auth.users(id uuid primary key,is_anonymous boolean default false);
create table public.profiles(user_id uuid,username text,country_code text);
create schema profile_metrics_private;
create schema disco_boards_private;
create table profile_metrics_private.games(game_id text primary key,points_complete_from date,attempts_complete boolean);
create table profile_metrics_private.earned_points(user_id uuid,game_id text,award_key jsonb,points int,earned_at timestamptz,primary key(user_id,game_id,award_key));
create view profile_metrics_private.point_events as select user_id,game_id,(earned_at at time zone 'UTC')::date earned_on,points from profile_metrics_private.earned_points;
create view profile_metrics_private.coverage as select '2025-01-01'::date points_complete_from,true attempts_complete;
create table profile_metrics_private.attempts(user_id uuid,game_id text);
do $$declare s text;begin
 foreach s in array array['tango','tango_hard','queens','queens_hard','zip','minesweeper','hashi','skyscrapers','akari','sudoku_daily','killer_daily'] loop
 execute format('create schema %I',s||'_private');
 execute format('create table %I.plays(user_id uuid,%I date,hard boolean,solved_at timestamptz,lost_at timestamptz)',s||'_private',case when s like '%daily' then 'week' else 'day' end);
 execute format('alter table %I.plays enable row level security',s||'_private');
 end loop;end$$;
-- Supply trusted local schema-only routine definitions. No stored data.
set check_function_bodies=off;
\i :routines
create function queens_private.today() returns date language sql stable as $$
 select akari_private.day_of(statement_timestamp())-1
$$;
-- Empty dependencies for unrelated individual scores and permission checks.
do $$
declare m text[];
begin
 for m in select regexp_matches(pg_get_functiondef('disco_boards_private.overall_totals(text)'::regprocedure),
    '(?:FROM|JOIN) ([a-z_0-9]+)\.([a-z_0-9]+)','gi') loop
   if m[1]='auth' or m[2]='profiles' then continue; end if;
   execute format('create schema if not exists %I',m[1]);
   execute format('create table if not exists %I.%I(user_id uuid,player_id int,flag_id int,
     airport_id int,solved boolean,league text,done bool,won bool,completed int,score bigint,
     sport text,game text,points int,player uuid)',m[1],m[2]);
 end loop;
 for m in select regexp_matches(pg_get_functiondef('public.disco_leaderboard_page(text,text,text,integer,integer)'::regprocedure),
   '''(public\.[a-z_0-9]+\([a-z, ]*\))''::regprocedure','g') loop
   if to_regprocedure(m[1]) is null then
     execute format('create function %s returns void language sql as %L',m[1],'select');
   end if;
 end loop;
end$$;
\ir install.sql
\ir check.sql
