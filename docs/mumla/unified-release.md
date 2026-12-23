# Unified Mumla release gates

The visible catalogue contains one Mumla. The public route is /play/mumla (Swedish) or /play/mumla?lang=eng (English); the old English URL continues to load the English engine and is normalized in the browser. The original game.js modules keep the independent RPC namespaces and the api.js blobs are unchanged. Only the header control and its busy guard changed in the game engines. Submitted guesses are restored from the existing server state; a not-yet-submitted guess is not carried through a language navigation.

There are still six individual Daily puzzles. Mumla's card is Continue while one mode is finished or started, Solved only when both won, and Not solved today when both finished but one was lost. Both dates and resets remain independent.

## Database integration

Before merging, audit current production definitions and grants using a read-only preflight. Add only read-only functions; do not rename, move, backfill, delete or rewrite any play, event, profile, score or registry rows. Keep legacy RPCs and Overall all-time/period calculations untouched. The UI expects:

- disco_mumla_board(p_period text,p_offset integer,p_limit integer): existing leaderboard page shape, one row per eligible account, combined Swe + Eng points and real tied ranks, using complete source data rather than limited top lists. Match current period coverage rules; reject/unavailable if coverage is incomplete. Preserve original guest/account access rules.
- disco_mumla_snapshot(): preserve the existing home snapshot; for a verified current account add the two original Mumla rows (one per language) with exact scores and counted_attempt booleans. Leave the six daily statuses intact. Use original IDs for activity counting; only subtract one duplicate if both IDs actually counted.
- disco_mumla_player_card(p_profile_id text): preserve original public card response and grants, add mumla_rank from the combined all-time ranking. The client sums both existing language rows and never derives rank from their separate ranks.

Run the fresh backup, isolated SQL verification, aggregate and per-account equivalence checks for all original score sources, legacy/Overall API checks, and guest and OAuth flow tests before production. Existing account/data and score history must be preserved. Keep branch deployment disabled. Verify the database installation before publishing the frontend.

Production preflight reviewed; transactional dry run reported 7 combined players and 181 points, and rolled back. Operator confirmed a fresh 25 MB backup passed pg_restore decoding and the production installation committed with 7 combined players and 182 points (one additional point since rehearsal). Installation guards checked original definitions/grants, per-account scores, Overall, history and public card/snapshot consistency. All-time, weekly and daily coverage available; monthly unavailable until complete. Source-level isolated JavaScript checks passed. Full browser regression, real guest/OAuth flow and production UI smoke checks were not run in this environment. Operator approved publication after database installation.
