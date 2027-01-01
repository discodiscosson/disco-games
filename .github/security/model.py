"""Fresh disposable PostgreSQL only. No inherited connection settings or network listener."""
from pathlib import Path
import os, shutil, subprocess, tempfile

binary = Path(shutil.which('initdb') or '/Applications/Postgres.app/Contents/Versions/17/bin/initdb').parent
with tempfile.TemporaryDirectory(prefix='disco-', dir='/tmp') as tmp:
    def run(name, *args, sql=None):
        return subprocess.run([binary / name, *args], cwd=tmp, check=True,
            env={'PATH': '/usr/bin:/bin', 'HOME': tmp, 'LC_ALL':'C'},
            input=sql, text=True, stdout=subprocess.PIPE).stdout

    run('initdb', '-D', 'db', '-U', 'fixture_owner', '-A', 'trust', '--no-locale', '-E', 'UTF8')
    run('pg_ctl', '-D', 'db', '-l', 'server.log', '-o', f"-h '' -k {tmp}", '-w', 'start')
    try:
        sql = Path(__file__).with_name('contract.sql').read_text()
        output = run('psql','-XAtq','-v','ON_ERROR_STOP=1','-h',tmp,'-U','fixture_owner','-d','postgres',sql=sql)
        passed = [line for line in output.splitlines() if line.startswith('PASS ')]
        if len(passed) != sql.count('select fixture.verify('):
            raise RuntimeError('Incomplete test run')
        print(len(passed), 'synthetic checks passed')
    finally:
        run('pg_ctl', '-D', 'db', '-w', 'stop')
