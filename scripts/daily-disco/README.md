# Daily Disco

Review-only migration. A frontend build never applies SQL. Production has not been migrated.

## Data flow

The ordered sources in install.sql define eligibility. The shell's dualDailyGames mirrors the registry for static rendering. Run node scripts/check-home-daily-panel.cjs after changing either. Register only server-validated games with both modes. Keep retired IDs resolvable for historical rounds.

A persisted move in a compatible game locks the Stockholm day, including an unsuccessful attempt. Opening a game without saving does not lock it. An account row serializes choices and round updates. The current selection and next preference can differ. The database ignores results for unselected games, older dates, losses, null solutions and mismatched identities. Standard awards still come from each game's own routine. The trigger relies on the private plays tables being written exclusively through trusted validation paths. Recheck grants and each solver before extending the registry.

Normal and Hard each add a single point keyed by date and mode in earned_points. A bonus is never logged as a game attempt. Seven Stockholm dates give at most 14 points. All-time scores and streaks update immediately. Existing day/week/month reports use UTC. In the first one or two local hours, bonuses are assigned to the upcoming UTC date so each UTC week also contains at most seven puzzle dates. Those entries appear in period reports at 00:00 UTC. Individual awards keep their original timestamps. Current streaks include yesterday until today's deadline. All rounds are retained. The UI shows the last 28 played dates.

## Isolation and verification

Use an empty local PostgreSQL 17 cluster on a private Unix socket, with NOLOGIN roles anon and authenticated. Use a fresh database named ddtest_<unique> owned by the test administrator. Never run fixture.sql, check.sql or race.sh on a hosted database. Supply a trusted local file containing schema-only pg_get_functiondef output for the six signatures listed in install.sql plus akari_private.day_of(timestamptz), public.disco_profile_activity() and public.disco_profile_day_games(date,text). Do not commit this file or any player rows.

    psql -X -v ON_ERROR_STOP=1 -v routines=/absolute/path/to/local-routines.sql -f scripts/daily-disco/fixture.sql
    bash scripts/daily-disco/race.sh

Export PGHOST, PGPORT and PGDATABASE for both commands. The fixture uses synthetic source writes and empty dependencies for unrelated games. It exercises the real leaderboard and profile activity functions. It does not run every individual puzzle solver, sign in with OAuth, or simulate the full hosted schema. Function body checks are disabled only in the fixture because unrelated dependencies are absent.

    node scripts/build.mjs
    node scripts/check-home-daily-panel.cjs
    node scripts/check-daily-disco.cjs
    node scripts/check-daily-disco.cjs webkit

Browser tests use local files and simulated sessions. DISCO_BROWSER_PATH selects the matching executable. DISCO_HOME_SCREENSHOTS optionally captures the panel. Vercel Preview keeps the existing production write guard.

## Release and recovery

1. Rehearse on a full sanitized staging clone with function body checks on. Compare all six definitions and ACLs, verify the snapshot, public player card, guest upgrade, player deletion and real server saves. Measure trigger contention, snapshot latency and index creation time. Reject drift. Check verified backup and restore readiness.
2. After approval, apply install.sql once as database owner in a low-traffic window. Check grants, private RLS and the scheduled first day. Activation defaults to the next Stockholm midnight. Deploy the reviewed shell before that boundary. Leave the feature disabled if verification fails.
3. Smoke-test ordinary scoring, the two bonus keys, period totals and profiles. Monitor failed saves and lock waits.
4. To stop awards, set enabled=false in the single private release row and revert the frontend. For trigger errors, disable the daily_disco trigger on all source tables in one owner transaction. Keep earned entries, rounds and read integrations intact for consistent totals. Before any awards exist, original routines can be restored transactionally from originals only if each current definition still matches installed. Revoke the customization RPC on withdrawal. After awards exist, use a reviewed forward fix. Never delete existing awards or silently backfill missed dates.
