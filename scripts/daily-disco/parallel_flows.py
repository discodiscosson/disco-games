"""Only for an empty, isolated Docker database. Run after flows.sql."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
import uuid

container = sys.argv[1]
assert subprocess.check_output(['docker','inspect','--format','{{.HostConfig.NetworkMode}}',container]).strip()==b'none'
command = ['docker','exec','-i','-u','postgres',container,'psql','-X','-w','-h','/tmp','-Atq','-U','supabase_admin','-d','dd229','-v','ON_ERROR_STOP=1']
def run(sql):
    result = subprocess.run(command, input=sql, text=True, capture_output=True, timeout=60)
    if result.returncode:
        raise RuntimeError(result.stderr.splitlines()[0][:130])
    return result.stdout.strip()

if run('select count(*) from auth.users;')!='0':
    raise RuntimeError('Empty database required')
prepare = Path(__file__).with_name('prepare.sql').read_text()
prepare = prepare[prepare.index('create temp table'):]
games = run('select game from daily_disco_private.sources order by position;').splitlines()
assert len(games)==9
for attempt in range(3):
    user = str(uuid.uuid4())
    run(f"insert into auth.users(id,is_anonymous) values('{user}',false);")
    start = f"""begin;
    set local lock_timeout='8s';
    set local statement_timeout='20s';
    set local request.jwt.claim.sub='{user}';
    """
    gate = run("select (clock_timestamp()+interval '3 seconds')::text;")
    wait = f"""select pg_sleep(greatest(0,extract(epoch from '{gate}'::timestamptz-clock_timestamp())));
    set local role authenticated;
    """
    jobs = [start + prepare + "select pg_temp.prepare_moves(akari_private.day_of(now()));" +
            wait + f"select pg_temp.play('{game}',{hard}); commit;"
            for game in games for hard in ['true','false']]
    for ids in [games[:7],games[2:],games[1:8],games[:7]]:
        jobs.append(start+wait+f"select public.disco_daily_customize(array{ids})->>'locked'; commit;")
    with ThreadPoolExecutor(max_workers=len(jobs)) as workers:
        list(workers.map(run,jobs))
    result=run(start+"""
      select count(*) filter(where game_id<>'daily-disco'),count(*) filter(where game_id='daily-disco')
      from profile_metrics_private.earned_points where user_id=auth.uid();
      select cardinality(normal),cardinality(hard),games @> normal and games @> hard
      from daily_disco_private.rounds where user_id=auth.uid();
      select public.disco_leaderboard_page('overall')#>>'{me,score}';
      rollback;""")
    assert result.splitlines()==['18|2','7|7|t','20'],result
    run(start+"set local role authenticated;select public.delete_my_account();commit;")
    print('PASS',attempt+1,'18 game sessions, 4 customizations, 20 total points')
