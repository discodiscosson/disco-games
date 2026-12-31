-- Apply once as the owner of the existing game routines. No client-supplied results.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog;
-- Avoid a mismatched definer that cannot read the private tables after installation.
do $$
begin
 if exists(select from pg_proc where oid in (
    'public.disco_home_snapshot()'::regprocedure,'public.disco_leaderboard_page(text,text,text,integer,integer)'::regprocedure,
    'public.disco_overall_leaderboard(integer)'::regprocedure,'public.disco_public_player_card(text)'::regprocedure,
    'public.disco_profile_activity()'::regprocedure)
    and proowner<>current_user::regrole)
 then raise exception 'Install as owner of the existing snapshot and leaderboard functions'; end if;
end $$;
do $$
begin
 if exists(select from (values('anon'),('authenticated')) roles(name)
    where has_any_column_privilege(name,'profile_metrics_private.earned_points','INSERT,UPDATE')
       or has_table_privilege(name,'profile_metrics_private.earned_points','DELETE,TRUNCATE'))
 then raise exception 'Direct client access to the award ledger'; end if;
 if queens_private.today() is distinct from akari_private.day_of(statement_timestamp())-1
 then raise exception 'Queens schedule offset changed'; end if;
end $$;
create schema daily_disco_private;
revoke all on schema daily_disco_private from public, anon, authenticated;

-- Order defines defaults. Only add sources whose plays are server validated.
create table daily_disco_private.sources (
  position smallint primary key, game text unique not null, source name unique not null,
  hard_source name unique
);
insert into daily_disco_private.sources values
 (1,'tango','tango_private','tango_hard_private'),
 (2,'zip','zip_private',null),
 (3,'minesweeper','minesweeper_private',null),
 (4,'queens-star-battle','queens_private','queens_hard_private'),
 (5,'hashi','hashi_private',null),
 (6,'skyscrapers','skyscrapers_private',null),
 (7,'akari','akari_private',null),
 (8,'sudoku-daily','sudoku_daily_private',null),
 (9,'killer-sudoku-daily','killer_daily_private',null);

create function daily_disco_private.defaults() returns text[]
language sql stable set search_path = pg_catalog as $$
 select array(select game from daily_disco_private.sources order by position limit 7)
$$;
-- CHECK constraints must depend only on the row, not on the contents of another table.
-- pg_restore can load preferences/rounds before sources. Validate eligibility with a
-- write trigger (created by pg_restore after table data) and at the public RPC.
create function daily_disco_private.valid_shape(ids text[]) returns boolean
language sql immutable set search_path = pg_catalog as $$
 select array_ndims(ids)=1 and array_lower(ids,1)=1 and cardinality(ids)=7
    and (select count(distinct id) from unnest(ids) as x(id))=7
$$;
create function daily_disco_private.valid(ids text[]) returns boolean
language sql stable set search_path = pg_catalog as $$
 select daily_disco_private.valid_shape(ids)
    and (select count(*) from daily_disco_private.sources where game=any(ids))=7
$$;
create table daily_disco_private.release (
 singleton boolean primary key check(singleton), first_day date not null, enabled boolean not null
);
insert into daily_disco_private.release values(true,'infinity',false);
create table daily_disco_private.preferences (
 user_id uuid primary key references auth.users on delete cascade,
 games text[] not null default daily_disco_private.defaults() check(daily_disco_private.valid_shape(games))
);
create table daily_disco_private.rounds (
 user_id uuid references auth.users on delete cascade, day date,
 games text[] not null check(daily_disco_private.valid_shape(games)),
 normal text[] not null default '{}', hard text[] not null default '{}',
 primary key(user_id,day), check(normal <@ games and hard <@ games)
);
-- Registry membership is enforced for every new or changed selection. The table
-- shape CHECK remains safe to evaluate while restoring a logical backup.
create function daily_disco_private.guard_selection() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
 if daily_disco_private.valid(new.games) is not true then
   raise exception 'Expected seven distinct compatible games' using errcode='22023';
 end if;
 return new;
end $$;
create trigger daily_disco_selection_guard before insert or update of games
 on daily_disco_private.preferences for each row execute function daily_disco_private.guard_selection();
create trigger daily_disco_selection_guard before insert or update of games
 on daily_disco_private.rounds for each row execute function daily_disco_private.guard_selection();
insert into profile_metrics_private.games(game_id,points_complete_from,attempts_complete)
 values ('daily-disco','-infinity',true);
create view daily_disco_private.scores as
 select user_id,sum(points)::bigint score from profile_metrics_private.earned_points
 where game_id='daily-disco' group by user_id;
create index daily_disco_awards on profile_metrics_private.earned_points(user_id)
 include(points) where game_id='daily-disco';

create function daily_disco_private.observe() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
 data jsonb := to_jsonb(new);
 d date := coalesce(data->>'day',data->>'week')::date;
 who uuid := new.user_id;
 game text := tg_argv[0];
 difficult boolean := case tg_argv[1] when 'dual' then (data->>'hard')::boolean
                         when 'hard' then true when 'normal' then false end;
 chosen text[];
 r daily_disco_private.rounds;
begin
 -- Queens uses yesterday's schedule key for today's Stockholm puzzle in both modes.
 if game='queens-star-battle' then d:=d+1; end if;
 if who is null or who is distinct from auth.uid() or difficult is null
    or d is distinct from akari_private.day_of(statement_timestamp())
    or not exists(select from daily_disco_private.release where enabled and first_day<=d)
    then return null; end if;
 -- Serialize customization and the first persisted move across all devices.
 insert into daily_disco_private.preferences(user_id) values(who) on conflict do nothing;
 select games into strict chosen from daily_disco_private.preferences where user_id=who for no key update;
 insert into daily_disco_private.rounds(user_id,day,games) values(who,d,chosen) on conflict do nothing;
 if new.solved_at is null or data->>'lost_at' is not null
    or akari_private.day_of(new.solved_at) is distinct from d
    or (tg_op='UPDATE' and old.solved_at is not null) then return null; end if;
 update daily_disco_private.rounds set
   normal=case when difficult then normal else array_append(normal,game) end,
   hard=case when difficult then array_append(hard,game) else hard end
 where user_id=who and day=d and game=any(games)
   and not (game=any(case when difficult then hard else normal end))
 returning * into r;
 if found and cardinality(case when difficult then r.hard else r.normal end)=7 then
   -- Canonical puzzle date for the UTC activity calendar. Boards use Stockholm bounds below.
   insert into profile_metrics_private.earned_points(user_id,game_id,award_key,points,earned_at)
   values(who,'daily-disco',jsonb_build_array(d,difficult),1,
          greatest(new.solved_at,d::timestamp at time zone 'UTC'))
   on conflict(user_id,game_id,award_key) do nothing;
 end if;
 return null;
end $$;

do $$
declare s record;
begin
 for s in select game,source,case when hard_source is null then 'dual' else 'normal' end as mode
     from daily_disco_private.sources union all
     select game,hard_source,'hard' from daily_disco_private.sources where hard_source is not null loop
   if not (select relrowsecurity from pg_class where oid=format('%I.plays',s.source)::regclass)
      or has_any_column_privilege('authenticated',format('%I.plays',s.source),'INSERT,UPDATE')
      or has_any_column_privilege('anon',format('%I.plays',s.source),'INSERT,UPDATE') then
     raise exception 'Untrusted source %',s.source;
   end if;
   execute format('create trigger daily_disco after insert or update on %I.plays
     for each row execute function daily_disco_private.observe(%L,%L)',s.source,s.game,s.mode);
 end loop;
end $$;

create function daily_disco_private.status() returns jsonb
language sql stable set search_path = pg_catalog as $$
 with context as (
   select auth.uid() who,akari_private.day_of(statement_timestamp()) today
 ), days as (
   select day,games,normal,hard,cardinality(normal)=7 n,cardinality(hard)=7 h
   from daily_disco_private.rounds,context where user_id=who and day<=today
 ), runs as (
   select kind,max(day) last_day,count(*) len from (
     select kind,day,day-row_number() over(partition by kind order by day)::int grp
     from days cross join (values('normal'),('perfect')) k(kind)
     where n and (kind='normal' or h)
   ) grouped group by kind,grp
 ), stats as (
   select count(*) filter(where n) normals,count(*) filter(where h) hards,
          count(*) filter(where n and h) perfects from days
 )
 select jsonb_build_object('day',today,'active',enabled and today>=first_day,
   'locked',r.day is not null,'games',coalesce(r.games,p.games,daily_disco_private.defaults()),
   'next',coalesce(p.games,daily_disco_private.defaults()),
   'normal',coalesce(r.normal,'{}'),'hard',coalesce(r.hard,'{}'),
   'stats',to_jsonb(stats)||jsonb_build_object('points',coalesce(s.score,0),
     'current',coalesce((select max(len) from runs where kind='normal' and last_day>=today-1),0),
     'best',coalesce((select max(len) from runs where kind='normal'),0),
     'perfectCurrent',coalesce((select max(len) from runs where kind='perfect' and last_day>=today-1),0),
     'perfectBest',coalesce((select max(len) from runs where kind='perfect'),0)),
   'history',(select jsonb_agg(to_jsonb(x) order by day desc) from
     (select day,games,normal,hard from days order by day desc limit 28) x))
 from context cross join daily_disco_private.release cross join stats
 left join days r on r.day=today left join daily_disco_private.preferences p on p.user_id=who
 left join daily_disco_private.scores s on s.user_id=who where who is not null
$$;

create function public.disco_daily_customize(p_games text[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare who uuid := auth.uid();
begin
 if who is null or not exists(select from auth.users where id=who) or daily_disco_private.valid(p_games) is not true then
   raise exception 'Expected seven distinct compatible games' using errcode='22023';
 end if;
 insert into daily_disco_private.preferences(user_id,games) values(who,p_games)
 on conflict(user_id) do update set games=excluded.games;
 return daily_disco_private.status();
end $$;
revoke all on function public.disco_daily_customize(text[]) from public,anon,authenticated;
grant execute on function public.disco_daily_customize(text[]) to authenticated;

-- Extend the deployed routines without replacing unrelated game logic.
create table daily_disco_private.originals (signature regprocedure primary key, original text, installed text);
do $$
declare sig regprocedure; src text; updated text; part text; marker text; a int; b int;
begin
 foreach sig in array array[
 'public.disco_overall_leaderboard(integer)'::regprocedure,
 'disco_boards_private.overall_totals(text)'::regprocedure,
 'public.disco_leaderboard_page(text,text,text,integer,integer)'::regprocedure,
 'disco_boards_private.game_rows(text)'::regprocedure,
 'public.disco_public_player_card(text)'::regprocedure,
 'public.disco_home_snapshot()'::regprocedure] loop
   src:=pg_get_functiondef(sig);
   if src like '%daily-disco%' then raise exception 'Already integrated %',sig; end if;
   marker:=case when src like '%WHEN ''daily-flags'' THEN%' then 'WHEN ''daily-flags'' THEN'
                else 'FROM daily_flags_private.scores' end;
   a:=strpos(src,marker);
   if a=0 or strpos(substr(src,a+1),marker)>0 then raise exception 'Unexpected definition %',sig; end if;
   a:=a-strpos(reverse(left(src,a-1)),chr(10))+1;
   b:=case when sig='disco_boards_private.game_rows(text)'::regprocedure
           then strpos(substr(src,a),'  WHEN ''queens-star-battle'' THEN')
           else strpos(substr(src,a),chr(10))+1 end;
   if b<=1 then raise exception 'Missing boundary %',sig; end if;
   part:=substr(src,a,b-1);
   updated:=replace(src,part,part||replace(replace(part,'daily-flags','daily-disco'),'daily_flags_private','daily_disco_private'));
   if sig='public.disco_leaderboard_page(text,text,text,integer,integer)'::regprocedure then
     updated:=replace(updated,'  start_day date;', '  disco_today date := akari_private.day_of(statement_timestamp());
  start_day date;');
     updated:=replace(updated,'e.earned_on BETWEEN start_day AND today',
       $bounds$case when e.game_id='daily-disco'
           then e.earned_on between date_trunc(p_period,disco_today::timestamp)::date and disco_today
           else e.earned_on between start_day and today end$bounds$);
     if updated not like '%disco_today date%' or updated not like '%and disco_today%' then raise exception 'Period drift'; end if;
   elsif sig='public.disco_home_snapshot()'::regprocedure then
     updated:=replace(updated,'''daily'',jsonb_build_object(','''daily_disco'',daily_disco_private.status(),''daily'',jsonb_build_object(');
     if updated not like '%daily_disco_private.status()%' then raise exception 'Snapshot drift'; end if;
   elsif sig='public.disco_public_player_card(text)'::regprocedure then
     updated:=replace(updated,'(''daily-flags''), (''car-plates'')','(''daily-flags''), (''daily-disco''), (''car-plates'')');
     updated:=replace(updated,'''daily-flags'', ''car-plates''','''daily-flags'', ''daily-disco'', ''car-plates''');
     if regexp_count(updated,'daily-disco')<>3 then raise exception 'Card drift'; end if;
   end if;
   if updated=src then raise exception 'No change %',sig; end if;
   execute updated;
   insert into daily_disco_private.originals values(sig,src,pg_get_functiondef(sig));
 end loop;
end $$;
-- Use identical week boundaries for the profile rank. The activity calendar stays UTC.
do $$
declare sig regprocedure:='public.disco_profile_activity()'::regprocedure;
 src text:=pg_get_functiondef(sig); updated text;
begin
 updated:=replace(src,' week_start date :=',' disco_today date := akari_private.day_of(statement_timestamp());
 week_start date :=');
 updated:=replace(updated,'e.earned_on BETWEEN week_start AND today',
   $bounds$case when e.game_id='daily-disco'
         then e.earned_on between date_trunc('week',disco_today::timestamp)::date and disco_today
         else e.earned_on between week_start and today end$bounds$);
 if updated not like '%disco_today date%' or updated not like '%and disco_today%' then raise exception 'Profile week drift'; end if;
 execute updated;
 insert into daily_disco_private.originals values(sig,src,pg_get_functiondef(sig));
end $$;
alter table daily_disco_private.sources enable row level security;
alter table daily_disco_private.preferences enable row level security;
alter table daily_disco_private.rounds enable row level security;
alter table daily_disco_private.release enable row level security;
alter table daily_disco_private.originals enable row level security;
revoke all on all tables in schema daily_disco_private from public,anon,authenticated;
revoke all on all functions in schema daily_disco_private from public,anon,authenticated;
commit;
