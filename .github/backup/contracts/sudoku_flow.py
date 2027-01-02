"""Private rehearsal adapter supplies a guarded executor and synthetic generator output."""
def verify(execute, game, grids, overlap):
    if not __debug__:
        raise RuntimeError('Assertions required')
    assert execute("SELECT current_database()='ddtest_main' AND inet_server_addr() IS NULL AND current_setting('listen_addresses')=''")=='t'
    killer=game=='killer-sudoku-daily'
    assert killer or game=='sudoku-daily'
    stem='killer_daily' if killer else 'sudoku_daily'
    schema=stem+'_private'
    def actor(n):
        return f"SET LOCAL request.jwt.claim.sub='{user(n)}'; SET LOCAL ROLE authenticated;"
    def user(n):
        return execute(f"SELECT md5('{n}')::uuid;")
    def points(n):
        return execute(f"""SELECT count(*),coalesce(sum(points),0),
          (SELECT count(*) FROM profile_metrics_private.game_attempts WHERE user_id='{user(n)}' AND game_id='{game}')
          FROM profile_metrics_private.earned_points WHERE user_id='{user(n)}' AND game_id='{game}';""")
    def call(mode,board,revision=0,submit=True,date='current_date'):
        assert board.isascii() and board.isdigit()
        return (f"public.disco_{stem}_{mode}write({date},'{board}',"
                f"array_fill(0,ARRAY[81]),{revision},{submit})")
    def check(n,expr):
        result=execute('BEGIN;'+actor(n)+'SELECT ('+expr+') IS TRUE; COMMIT;')
        if result!='t':
            raise RuntimeError('Unexpected '+game+' contract')
    def send(n,mode,board,status,**kw):
        check(n,call(mode,board,**kw)+f"->>'status'='{status}'")
    def invalid(n,expr):
        execute('BEGIN;'+actor(n)+f"""DO $$ BEGIN
          PERFORM {expr};
          RAISE EXCEPTION 'Expected input rejection';
          EXCEPTION WHEN invalid_parameter_value THEN NULL;
        END $$; ROLLBACK;""")
    execute(f"""DO $$ DECLARE ctx text; BEGIN
      BEGIN UPDATE {schema}.puzzles SET week=week;
        RAISE EXCEPTION 'Immutable grid expected' USING ERRCODE='23514';
      EXCEPTION WHEN raise_exception THEN
        GET STACKED DIAGNOSTICS ctx = PG_EXCEPTION_CONTEXT;
        IF position('{schema}.validate()' in ctx)=0 THEN RAISE; END IF;
      END;
    END $$;""")
    for mode,grid in zip(['','hard_'],grids):
        rpc=f'public.disco_{stem}_{mode}'
        board=grid['solution']
        initial=grid.get('givens','0'*81)
        pos=initial.index('0')
        wrong=board[:pos]+str(int(board[pos])%9+1)+board[pos+1:]
        # Confirm state and role boundary before any new progress.
        assert execute(f"""BEGIN; SET LOCAL ROLE anon;
          SELECT ({rpc}state() @> '{{"board":null,"started":false}}'
            AND NOT ({rpc}state() ? 'solution')
            AND NOT has_function_privilege('anon','{rpc}write(date,text,integer[],integer,boolean)','EXECUTE'));
          ROLLBACK;""")=='t'
        for day in ['current_date-1','current_date+1']:
            send(1,mode,initial,'stale',date=day,submit=False)
        invalid(1,call(mode,'1',submit=False))
        invalid(1,call(mode,initial,-1,False))
        invalid(1,call(mode,initial,0,False).replace('array_fill(0','array_fill(512'))
        if not killer:
            clue=next(i for i,v in enumerate(initial) if v!='0')
            invalid(1,call(mode,initial[:clue]+'0'+initial[clue+1:],submit=False))
        send(1,mode,initial,'conflict',revision=2,submit=False)
        check(1,f"{rpc}stats()->>'solved'='0'")
        if killer:
            # Exercise the unchanged routine until the external cage dependency.
            assert execute("SELECT to_regnamespace('killer_private') IS NULL")=='t'
            execute("BEGIN;"+actor(1)+f"""DO $$ BEGIN
              PERFORM {call(mode,board)};
              RAISE EXCEPTION 'Unexpected dependency change';
              EXCEPTION WHEN invalid_schema_name THEN
                IF position('killer_private' in SQLERRM)=0 THEN RAISE; END IF;
            END $$; ROLLBACK;""")
            assert points(1)=='0|0|0'
            continue
        send(1,mode,initial,'saved',submit=False)
        send(1,mode,initial,'conflict',submit=False)
        send(1,mode,wrong,'incorrect',revision=1)
        previous=1 if mode else 0
        assert points(1)==f'{previous}|{previous}|1'
        check(2,f"{rpc}state() @> '{{\"board\":null,\"revision\":0}}'")
        send(1,mode,board,'solved',revision=2)
        send(1,mode,board,'solved',revision=2)
        assert points(1)==f'{previous+1}|{previous+1}|1'
        check(1,f"{rpc}stats()->>'solved'='1'")
        # A registered member and an authenticated guest finish independently.
        send(3,mode,board,'solved')
        assert points(3)==points(1)
        assert points(2)=='0|0|0'
        assert execute(f"SELECT score FROM {schema}.scores WHERE user_id='{user(1)}';")==str(previous+1)
        print(game,mode or 'normal','save, incorrect, completion, replay, statistics, guest and member PASS')
    if killer:
        print(game,'both modes: read, revisions, dates and input checks PASS; fresh submission BLOCKED by missing cage dependency')
        return
    for n,other,abort,count in [(4,False,False,1),(5,True,False,2),(6,False,True,1)]:
        def finish(h):
            return actor(n)+'SELECT '+call('hard_' if h else '',grids[int(h)]['solution'])+"->>'status';"
        overlap(execute,finish(False),finish(other),abort=abort)
        execute('BEGIN;'+finish(False)+'COMMIT;')
        assert points(n)==f'{count}|{count}|1'
        assert execute(f"SELECT count(*) FROM {schema}.plays WHERE user_id='{user(n)}' AND solved_at IS NOT NULL;")==str(count)
        print(game,'observed overlap, separate modes',other,'rollback',abort,'PASS')
