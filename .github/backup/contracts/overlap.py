"""Schedule two existing SQL operations and require an observed blocker."""
from concurrent.futures import ThreadPoolExecutor

def overlap(execute, first, second, *, abort=False):
    first_sql = """
    BEGIN;
    SET LOCAL application_name='fixture_first';
    """ + first + """
    DO $$ DECLARE until_at timestamptz:=clock_timestamp()+interval '8 seconds'; BEGIN
      PERFORM pg_advisory_xact_lock(827, 29);
      WHILE NOT EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database()
        AND application_name='fixture_second' AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) LOOP
        IF clock_timestamp()>until_at THEN RAISE EXCEPTION 'Overlap not observed'; END IF;
        PERFORM pg_stat_clear_snapshot();
        PERFORM pg_sleep(0.02);
      END LOOP;
    END $$;
    """ + ('ROLLBACK;' if abort else 'COMMIT;')
    second_sql = """
    BEGIN;
    SET LOCAL application_name='fixture_second';
    DO $$ DECLARE until_at timestamptz:=clock_timestamp()+interval '8 seconds'; BEGIN
      WHILE NOT EXISTS(SELECT FROM pg_locks WHERE locktype='advisory'
        AND classid=827 AND objid=29 AND granted) LOOP
        IF clock_timestamp()>until_at THEN RAISE EXCEPTION 'First event missing'; END IF;
        PERFORM pg_sleep(0.02);
      END LOOP;
    END $$;
    """ + second + 'COMMIT;'
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(execute,[first_sql,second_sql]))
