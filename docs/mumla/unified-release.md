# Unified Mumla release gates

The visible catalogue contains one Mumla. The public route is /play/mumla (Swedish) or /play/mumla?lang=eng (English); the old English URL continues to load the English engine and is normalized in the browser. The original game.js modules keep the independent RPC namespaces and the api.js blobs are unchanged. Only the header control and its busy guard changed in the game engines. Submitted guesses are restored from the existing server state; a not-yet-submitted guess is not carried through a language navigation.

There are still six individual Daily puzzles. Mumla's card is Continue while one mode is finished or started, Solved only when both won, and Not solved today when both finished but one was lost. Both dates and resets remain independent.

## Database gate (not installed)

Before merging, audit current production definitions and grants using a read-only preflight. Add only read-only functions; do not rename, move, backfill, delete or rewrite any play, event, profile, score or registry rows. Keep legacy RPCs and Overall all-time/period calculations untouched. The UI expects:

- disco_mumla_board(p_period text,p_offset integer,p_limit integer): existing leaderboard page shape, one row per eligible account, combined Swe + Eng points and real tied ranks, using complete source data rather than limited top lists. Match current period coverage rules; reject/unavailable if coverage is incomplete. Preserve original guest/account access rules.
- disco_mumla_snapshot(): preserve the existing home snapshot; for a verified current account add the two original Mumla rows (one per language) with exact scores and counted_attempt booleans. Leave the six daily statuses intact. Use original IDs for activity counting; only subtract one duplicate if both IDs actually counted.
- disco_mumla_player_card(p_profile_id text): preserve original public card response and grants, add mumla_rank from the combined all-time ranking. The client sums both existing language rows and never derives rank from their separate ranks.

Run the fresh backup, isolated SQL verification, aggregate and per-account equivalence checks for all original score sources, legacy/Overall API checks, and guest and OAuth flow tests before production. Existing account/data and score history must be preserved. Keep the PR draft and branch deployment disabled until the gates pass.

No production SQL has been run for this change. Source-level and isolated JavaScript logic checks passed; the full shell/browser regression suites, SQL implementation and integration verification remain release gates.
