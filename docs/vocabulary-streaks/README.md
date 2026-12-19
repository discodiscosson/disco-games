# What? and Va? streaks

A valid answer updates the two server-owned counters on the existing player and game row. The same lock that protects a round applies to streaks. A successful new completion increments the current run. Wrong answers and skips reset it. Replayed tokens and rejected answers leave it alone. A server transaction that committed before a lost response is reflected when the player resumes. Game progress and public best runs keep their existing account and privacy boundaries.

The supplied read-only export verified the installed `vocab_advance`, snapshot, start, player constraints, scoring trigger, account deletion and both public profile RPCs. The migration keeps Profile's attempt recording and the existing scoring trigger. It changes neither vocabulary nor Overall ranking. Prior completions are preserved and no streak is inferred from them.

Guest-to-new-Google linking keeps the same Supabase account ID, so no additional data transfer is needed. The existing switch to a different Google account still loads that account's own progress. The test changes the same verified account from guest to registered in isolation.

## Release review

The complete SQL package is delivered separately. Its guarded migration adds two private counters, extends the snapshot and exposes best runs in the existing public profile payloads. Apply only after approval and after the read-only preflight agrees with the reviewed definitions. Run the included verification before deploying the client. The client can read an older snapshot without showing invented metrics.

Rollback restores the four RPC definitions and preserves verified records. If streak recording is subsequently re-enabled, the current runs start again at zero because answers during the gap were untracked. Best runs remain intact. Automatic deployment is disabled for this branch.

## Verification

- PostgreSQL 17 passed tests with the installed function definitions, including historical completions, both games, stale and invalid tokens, transaction cancellation, skipped and wrong answers, existing points and attempt recording, guest linking, public best runs and deletion.
- Two PostgreSQL sessions using the same round token committed one completion, one points event and one streak increment. Rollback and reinstall preserved the completed words and verified best run.
- Chromium and WebKit fixtures cover both games, mobile guests and desktop registered players, both themes, reload, duplicate interaction, lost response and retry, older snapshots and both vocabulary rows on the Public Player Card. Screenshots use synthetic questions and accounts.
