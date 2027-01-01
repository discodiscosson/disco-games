"""Exercise the shipped Daily Disco installer and existing CI assertions offline."""
from pathlib import Path
import os, subprocess, tempfile
from game_tables import exercise
from bonus_race import exercise_bonus
from archive import BIN, backup, verify

source=Path(__file__).resolve().parents[2]/'scripts/daily-disco'
os.umask(0o077)
with tempfile.TemporaryDirectory(prefix='disco-check-',dir='/tmp') as tmp:
    def run(name,*args,sql=None):
        p=subprocess.run([BIN/name,*args],cwd=tmp,env={'PATH':'/usr/bin:/bin','HOME':tmp,'LC_ALL':'C'},
                         input=sql,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120)
        if p.returncode:
            raise SystemExit('Failed '+name+' at '+stage+' '+str(p.returncode))
        return p.stdout.strip()
    def sql(db,statement):
        return run('psql','-XAtq','-h',tmp,'-U','postgres','-v','ON_ERROR_STOP=1','-d',db,sql=statement)
    stage='fresh local cluster'
    run('initdb','-D','pg','--no-locale','-E','UTF8','-A','trust','-U','postgres')
    run('pg_ctl','-D','pg','-l','log','-o',f"-h '' -k {tmp}",'-w','start')
    try:
        if sql('postgres',b"select inet_server_addr() is null and current_setting('listen_addresses')='';")!=b't':
            raise SystemExit('Unexpected server')
        for db in ['ddtest_ci','ddtest_restore','other_restore']:
            run('createdb','-h',tmp,'-U','postgres',db)
        for stage in ['ci-fixture.sql','install.sql','schedule.sql','ci-exercise.sql','ci-verify.sql']:
            sql('ddtest_ci',(source/stage).read_bytes())
            print(stage,'PASS')
        stage='second archive marker'
        sql('postgres',b'create table marker(n int); insert into marker values(42);')
        stage='backup'
        folder,key=backup(Path(tmp),[['-h',tmp,'-U','postgres','-d',name] for name in ['ddtest_ci','postgres']],local=True)
        verify(folder,key)
        stage='restore'
        for db,name in [('ddtest_restore','guess-the-career'),('other_restore','mumla')]:
            run('pg_restore','-h',tmp,'-U','postgres','--exit-on-error','-d',db,folder/(name+'.dump'))
        if sql('other_restore',b'select n from marker;')!=b'42':
            raise SystemExit('Marker mismatch')
        sql('ddtest_restore',(source/'ci-verify.sql').read_bytes())
        print('Both restores and Daily Disco re-verification PASS')

        stage='isolated retention'
        sql('ddtest_restore', b"""
        BEGIN;
        DO $$
        DECLARE target uuid;
        BEGIN
        IF current_database() <> 'ddtest_restore' OR inet_server_addr() IS NOT NULL
           OR current_setting('listen_addresses')<>'' OR (SELECT count(*) FROM auth.users)<>114
           THEN RAISE EXCEPTION 'isolation'; END IF;
        SELECT user_id INTO STRICT target FROM daily_disco_private.preferences
            JOIN daily_disco_private.rounds USING(user_id) LIMIT 1;
        INSERT INTO daily_disco_private.preferences(user_id,games)
          SELECT u.id,p.games FROM auth.users u CROSS JOIN daily_disco_private.preferences p
          WHERE p.user_id=target AND u.id<>target AND NOT u.is_anonymous
            AND NOT EXISTS(SELECT FROM daily_disco_private.preferences WHERE user_id=u.id)
            AND NOT EXISTS(SELECT FROM daily_disco_private.rounds WHERE user_id=u.id) LIMIT 1;
        INSERT INTO daily_disco_private.rounds(user_id,day,games)
          SELECT p.user_id,r.day,p.games FROM daily_disco_private.preferences p
          CROSS JOIN daily_disco_private.rounds r WHERE p.user_id<>target AND r.user_id=target
          AND NOT EXISTS(SELECT FROM daily_disco_private.rounds WHERE user_id=p.user_id) LIMIT 1;
        IF NOT FOUND THEN RAISE EXCEPTION 'other users'; END IF;
        CREATE TEMP TABLE remaining ON COMMIT DROP AS
          SELECT to_jsonb(p) item FROM daily_disco_private.preferences p WHERE user_id<>target
          UNION ALL SELECT to_jsonb(r) FROM daily_disco_private.rounds r WHERE user_id<>target;
        DELETE FROM auth.users WHERE id=target;
        IF NOT FOUND OR EXISTS(SELECT FROM auth.users WHERE id=target)
          OR EXISTS(SELECT FROM daily_disco_private.preferences WHERE user_id=target)
          OR EXISTS(SELECT FROM daily_disco_private.rounds WHERE user_id=target)
          THEN RAISE EXCEPTION 'retention'; END IF;
        CREATE TEMP TABLE after_delete ON COMMIT DROP AS
          SELECT to_jsonb(p) item FROM daily_disco_private.preferences p
          UNION ALL SELECT to_jsonb(r) FROM daily_disco_private.rounds r;
        IF NOT EXISTS (SELECT FROM remaining) OR EXISTS(
           (TABLE remaining EXCEPT ALL TABLE after_delete) UNION ALL
           (TABLE after_delete EXCEPT ALL TABLE remaining))
          THEN RAISE EXCEPTION 'other users'; END IF;
        END $$;
        ROLLBACK;""")
        sql('ddtest_restore',(source/'ci-verify.sql').read_bytes())
        print('Daily Disco preferences, rounds, other users and rollback PASS')
        # Only the restored disposable cluster receives the profile migrations.
        stage='existing profile fixture'
        profiles=[line for line in (source/'fixture.sql').read_bytes().splitlines()
                  if line.startswith(b'create table public.profiles(')]
        if len(profiles)!=1:
            raise SystemExit('Expected the existing Daily Disco profile fixture')
        sql('ddtest_restore',profiles[0])
        docs=source.parents[1]/'docs'
        for stage,columns in [('profile-customization/01_create_profile_style.sql',8),
                              ('profile-day-breakdown/01_add_day_breakdown.sql',6)]:
            sql('ddtest_restore',(docs/stage).read_bytes())
            result=sql('ddtest_restore',(docs/stage).with_name('02_verify.sql').read_bytes())
            if result!=b'|'.join([b't']*columns):
                raise SystemExit('Profile verification failed at '+stage)
        stage='profile roles'
        for script in ['profile-roles.sql','profile-retention.sql']:
            stage=script
            sql('ddtest_restore',Path(__file__).with_name(script).read_bytes())
            print(script,'PASS')
        sql('ddtest_restore',(source/'ci-verify.sql').read_bytes())
        stage='concurrent Daily Disco bonus'
        run('createdb','-h',tmp,'-U','postgres','-T','ddtest_restore','ddtest_race')
        exercise_bonus(sql)
        print('Overlapping final events, retry and single bonus PASS')
        stage='game tables'
        run('createdb','-h',tmp,'-U','postgres','ddtest_games')
        exercise(sql)
        print('Game tables, score views, uniqueness and retention PASS')
        stage='rollback checks'
        for script in ['pause.sql','isolate-triggers.sql']:
            sql('ddtest_restore',(source/script).read_bytes())
        ok=sql('ddtest_restore',b"""select not exists(select from daily_disco_private.release where enabled)
          and not has_function_privilege('authenticated','public.disco_daily_customize(text[])','EXECUTE')
          and (select count(*) from pg_trigger where tgname='daily_disco' and tgenabled='D')=11
          and (select sum(points) from profile_metrics_private.earned_points where game_id='daily-disco')=2
          and fixture.ordinary_digest()=(select digest from fixture.baseline);""")
        if ok!=b't':
            raise SystemExit('Rollback mismatch')
        print('Pause, historical totals and trigger isolation PASS')
        for item in ['mumla.dump','SHA256.json']:
            f=folder/item
            data=f.read_bytes()
            f.write_bytes(data[:-1])
            try:
                verify(folder,key)
            except ValueError:
                print('Rejected changed',item)
            else:
                raise SystemExit('Missing integrity rejection')
            f.write_bytes(data)
    finally:
        run('pg_ctl','-D','pg','-m','fast','-w','stop')
