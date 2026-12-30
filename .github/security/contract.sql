begin;
create role anon;
create role authenticated;
create schema fixture;
grant usage on schema fixture to anon,authenticated;
create table fixture.profile(owner_id int primary key, label text);
create table fixture.progress(owner_id int primary key, amount int);
insert into fixture.profile values(1,'A'),(2,'B'),(3,'guest');
insert into fixture.progress values(1,1),(2,2),(3,3);
alter table fixture.profile enable row level security;
alter table fixture.progress enable row level security;
grant select,update(label) on fixture.profile to authenticated;
grant select on fixture.progress to anon,authenticated;
create policy read_progress on fixture.progress for select to authenticated using (owner_id=current_setting('fixture.uid')::int);
create policy read_profile on fixture.profile for select to authenticated using (owner_id=current_setting('fixture.uid')::int);
create policy edit_profile on fixture.profile for update to authenticated using (owner_id=current_setting('fixture.uid')::int);
create function fixture.verify(ok boolean, caption text) returns text language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL %',caption; end if;return 'PASS '||caption;end$$;
set local role anon;
select fixture.verify(count(*)=0,'no session progress empty') from fixture.progress;
select fixture.verify(not has_table_privilege(current_user,'fixture.profile','select'),'no session profile denied');
set local role authenticated;
set local fixture.uid='1';
select fixture.verify(array_agg(owner_id)=array[1],'1 own profile only') from fixture.profile;
select fixture.verify(array_agg(amount)=array[1],'1 own progress only') from fixture.progress;
with edits as (update fixture.profile set label='ok' returning owner_id)
select fixture.verify(array_agg(owner_id)=array[1],'1 update own only') from edits;
select fixture.verify(not has_any_column_privilege(current_user,'fixture.progress','update,insert') and not has_table_privilege(current_user,'fixture.progress','delete'),'1 progress read only');
set local fixture.uid='2';
select fixture.verify(array_agg(owner_id)=array[2],'2 own profile only') from fixture.profile;
select fixture.verify(array_agg(amount)=array[2],'2 own progress only') from fixture.progress;
with edits as (update fixture.profile set label='ok' returning owner_id)
select fixture.verify(array_agg(owner_id)=array[2],'2 update own only') from edits;
select fixture.verify(not has_any_column_privilege(current_user,'fixture.progress','update,insert') and not has_table_privilege(current_user,'fixture.progress','delete'),'2 progress read only');
set local fixture.uid='3';
select fixture.verify(array_agg(owner_id)=array[3],'3 own profile only') from fixture.profile;
select fixture.verify(array_agg(amount)=array[3],'3 own progress only') from fixture.progress;
with edits as (update fixture.profile set label='ok' returning owner_id)
select fixture.verify(array_agg(owner_id)=array[3],'3 update own only') from edits;
select fixture.verify(not has_any_column_privilege(current_user,'fixture.progress','update,insert') and not has_table_privilege(current_user,'fixture.progress','delete'),'3 progress read only');
reset role;
-- Reference model only. The client supplies a round identifier, never points.
create table fixture.solutions(round_id int primary key, earned int check(earned between 0 and 5));
insert into fixture.solutions values (101,3),(102,2);
create table fixture.awards(owner_id int, round_id int, earned int, primary key(owner_id,round_id));
create table fixture.admin_log(event text);
create function fixture.claim(round_key int) returns int language sql security definer
set search_path = pg_catalog, pg_temp as $$
  insert into fixture.awards
  select owner_id, round_id, earned from fixture.progress join fixture.solutions
    on round_id=round_key and owner_id=round_id-100
  where owner_id=current_setting('fixture.uid')::int
  on conflict do nothing returning earned
$$;
revoke all on function fixture.claim(int) from public;
grant execute on function fixture.claim(int) to authenticated;
set local role anon;
select fixture.verify(not has_function_privilege(current_user,'fixture.claim(int)','execute'),'signed out cannot claim');
set local role authenticated;
select fixture.verify(not has_table_privilege(current_user,'fixture.admin_log','select,insert,update,delete'),'no admin actions');
select fixture.verify(not has_column_privilege(current_user,'fixture.profile','owner_id','update'),'immutable profile owner');
select fixture.verify(not has_any_column_privilege(current_user,'fixture.solutions','select'),'hidden answers');
select fixture.verify(not has_any_column_privilege(current_user,'fixture.awards','insert,update'),'no direct points');
select fixture.verify(not has_table_privilege(current_user,'fixture.profile','delete'),'no direct account deletion');
select fixture.verify(fixture.claim(101) is null,'guest cannot use another round');
set local fixture.uid='1';
select fixture.verify(fixture.claim(102) is null,'wrong account');
select fixture.verify(fixture.claim(null) is null and fixture.claim(-1) is null,'invalid key');
select fixture.verify(fixture.claim(101)=3,'server award');
select fixture.verify(fixture.claim(101) is null,'replay ignored');
reset role;
select fixture.verify(count(*)=1 and sum(earned)=3,'exactly once') from fixture.awards;
rollback;
