"""Run original table, constraint and score-view definitions, not an installer."""
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
# Directory, schema, normal grid size. No production seeds or scheduled bank.
GAMES = {
    'akari': ('akari_private', 7),
    'skyscrapers': ('skyscrapers_private', 4),
    'kakuro': ('kakuro_private', 7),
    'battleships': ('battleships_private', 8),
    'slitherlink': ('slitherlink_private', 7),
    'discodoku': ('discodoku_private', 6),
    'sudoku-daily': ('sudoku_daily_private', 0),
    'killer-sudoku-daily': ('killer_daily_private', 0),
    'daily-flags': ('daily_flags_private', 0),
}


def sample(game, size, hard=False):
    generator = 'killer-daily' if game == 'killer-sudoku-daily' else game
    js = """
    const [name, size, mode] = process.argv.slice(1);
    const mod = await import('./scripts/generate-' + name + '.mjs');
    const seeds = Array.from({length:20}, (_,i) => 71423+i);
    const sample = Number(size) ? mod.generate(Number(size), seeds[0]) : mod.bank(1,seeds)[Number(mode)][0];
    process.stdout.write(JSON.stringify(sample));
    """
    child = subprocess.run(['node', '--input-type=module', '-e', js, generator, str(size), str(int(hard))],
                           cwd=ROOT, stdin=subprocess.DEVNULL, capture_output=True, timeout=30)
    if child.returncode:
        raise SystemExit('Synthetic generator failed for '+game)
    return json.loads(child.stdout)


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def data(game, size):
    if game == 'daily-flags':
        return ("current_date,ARRAY(SELECT md5(i::text)::uuid FROM generate_series(1,10) i)",
                "id,current_date,to_jsonb(array_fill(1,ARRAY[10])),CASE WHEN n=3 THEN 9 ELSE 10 END,now()")
    item = sample(game, size)
    solution = literal(item['solution'])
    if not size:
        clue = item['givens'] if 'givens' in item else json.dumps(item['cages'])
        return (f"current_date,false,{literal(clue)},{solution}",
                f"id,current_date,false,{solution},array_fill(0,ARRAY[81]),1,CASE WHEN n<3 THEN now() END")
    clue = item['clues']
    if game == 'skyscrapers':
        clue = ''.join(str(v) for side in ['top','bottom','left','right'] for v in clue[side])
    if game == 'kakuro':
        clue = '{'+','.join(map(str,clue))+'}'
    if not isinstance(clue,str):
        clue = json.dumps(clue)
    board = item['solution']
    if game in ('kakuro','discodoku'):
        board = ''.join('00'+v for v in board)
    return (f"false,date '2024-01-01',1,{literal(clue)},{solution}",
            f"id,false,date '2024-01-01',{literal(board)},ARRAY[]::text[],1,CASE WHEN n<3 THEN now() END")


def daily_sudoku_contract(game, schema, template, fixture):
    # Reuse the original save/status/stats/state routines and documented grants.
    # No solver or ledger stubs. Only replay, validation and read paths are invoked.
    # The synthetic grids are already loaded. Exercise the original
    # immutability branch without substituting a bank validator.
    start = template.index('CREATE FUNCTION '+schema+'.validate()')
    stop = template.index('INSERT INTO profile_metrics_private.games', start)
    uid = fixture[fixture.index('CREATE FUNCTION auth.uid()'):].split('$$;',1)[0]+'$$;'
    day = fixture[fixture.index('CREATE FUNCTION akari_private.day_of('):].split('$$;',1)[0]+'$$;'
    hard = sample(game, 0, hard=True)
    clue = hard['givens'] if 'givens' in hard else json.dumps(hard['cages'])
    tests = (ROOT/'.github/backup/sudoku-contract.sql').read_text()
    prefix = 'disco_killer_daily' if game == 'killer-sudoku-daily' else 'disco_sudoku_daily'
    return ('SAVEPOINT sudoku_case; CREATE SCHEMA akari_private;' + uid + day +
            f"INSERT INTO {schema}.puzzles VALUES(current_date,true,{literal(clue)},{literal(hard['solution'])});" +
            template[start:stop] +
            tests.replace('@rpc@',prefix).replace('@schema@',schema) +
            'ROLLBACK TO sudoku_case;')


def exercise(sql):
    fixture = (ROOT/'scripts/daily-disco/ci-fixture.sql').read_text()
    user_table, = [line for line in fixture.splitlines() if line.startswith('CREATE TABLE auth.users(')]
    guard = """BEGIN;
    DO $$ BEGIN
      IF current_database()<>'ddtest_games' OR inet_server_addr() IS NOT NULL
         OR current_setting('listen_addresses')<>'' THEN RAISE EXCEPTION 'Isolated cluster required'; END IF;
    END $$;
    SET LOCAL standard_conforming_strings=on;
    SET LOCAL TIME ZONE 'Europe/Stockholm';
    SET LOCAL search_path=pg_catalog;
    CREATE SCHEMA auth;
    """
    for game,(schema,size) in GAMES.items():
        template = (ROOT/'docs'/game/'schema-template.sql').read_text()
        # Copy intact SQL sections only. Exclude bank, deployment guards and integration edits.
        start = template.index('CREATE SCHEMA '+schema+';')
        end = template.index('ALTER TABLE '+schema+'.originals ENABLE ROW LEVEL SECURITY;',start)
        ddl = template[start:template.index(';',end)+1]
        view, = re.findall(r'CREATE VIEW '+schema+r'\.scores AS[^;]+;',template)
        puzzle, play = data(game,size)
        print('Checking tables and score view:',game,flush=True)
        statement = guard + user_table + ddl + view + f"""
        INSERT INTO auth.users(id) SELECT md5(i::text)::uuid FROM generate_series(1,3) i;
        INSERT INTO {schema}.puzzles VALUES({puzzle});
        INSERT INTO {schema}.plays SELECT {play}
          FROM generate_series(1,3) n JOIN auth.users ON id=md5(n::text)::uuid;
        """
        if game in ('sudoku-daily','killer-sudoku-daily'):
            statement += daily_sudoku_contract(game, schema, template, fixture)
        if game == 'daily-flags':
            start = template.index('CREATE FUNCTION daily_flags_private.stats(')
            stop = template.index('CREATE FUNCTION daily_flags_private.payload(', start)
            statement += template[start:stop] + """
            DO $$ BEGIN
              IF daily_flags_private.status(md5('1')::uuid,current_date)->>'status' IS DISTINCT FROM 'solved'
                OR daily_flags_private.status(md5('3')::uuid,current_date)->>'status' IS DISTINCT FROM 'lost'
                OR daily_flags_private.stats(md5('1')::uuid,current_date)->>'solved' IS DISTINCT FROM '1'
                OR daily_flags_private.stats(md5('1')::uuid,current_date-1)->>'solved' IS DISTINCT FROM '0'
                OR daily_flags_private.stats(md5('3')::uuid,current_date)->>'solved' IS DISTINCT FROM '0'
              THEN RAISE EXCEPTION 'Daily Flags total mismatch'; END IF;
            END $$;
            """
        if size:
            start = template.index('CREATE FUNCTION '+schema+'.immutable_puzzle()')
            trigger = template.index('CREATE TRIGGER immutable_puzzle ',start)
            statement += template[start:template.index(';',trigger)+1]
            statement += f"""
            DO $$ BEGIN
              BEGIN
                UPDATE {schema}.puzzles SET number=number;
                RAISE EXCEPTION 'Expected immutable puzzle' USING ERRCODE='23514';
              EXCEPTION WHEN raise_exception THEN
                IF SQLERRM NOT LIKE 'Published % puzzles are immutable' THEN RAISE; END IF;
              END;
            END $$;
            """
            if game in ('discodoku','kakuro'):
                statement += f"""
                DO $$ BEGIN
                  IF (SELECT bool_and(r.board={schema}.encode_solution(p.solution))
                      FROM {schema}.plays r CROSS JOIN {schema}.puzzles p) IS NOT TRUE
                  THEN RAISE EXCEPTION 'Board encoding mismatch'; END IF;
                END $$;
                """
            statement += f"""
            DO $$ BEGIN
              IF (SELECT {schema}.valid_solution(solution,hard,clues)
                    FROM {schema}.puzzles) IS DISTINCT FROM true
                 OR (SELECT bool_and({schema}.valid_board(r.board,p.hard,p.clues) IS TRUE)
                     FROM {schema}.plays r CROSS JOIN {schema}.puzzles p) IS DISTINCT FROM true
              THEN RAISE EXCEPTION 'Generated board mismatch'; END IF;
            END $$;
            """
        statement += (ROOT/'.github/backup/game-assertions.sql').read_text().replace('@schema@',schema)
        sql('ddtest_games',statement.encode())
