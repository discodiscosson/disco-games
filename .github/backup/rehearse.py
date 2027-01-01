"""Exercise the shipped Daily Disco installer and existing CI assertions offline."""
from pathlib import Path
import os, subprocess, tempfile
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
