# Public Player Card SQL candidate

1. Run `00_preflight.sql` read-only. Check the installed signatures and checksums against the guard in `01_public_player_card.sql`. The rank rules come from CSV 98 and the guarded views from CSV 95.
2. After approval, run `01_public_player_card.sql` as the migration owner. It adds one RPC and aborts on a mismatched reviewed function or view. It only grants execution to the existing public API roles.
3. Run `02_verify.sql` as the database owner. It compares up to ten sampled cards with Overall and the 26 existing Leaderboards. The verifier sets the sampled subject only inside a read-only transaction and uses the existing RPCs’ own `me.pos`. Check the notice counts. A gated call or an empty sample does not count as verification of its rank.
4. `90_rollback.sql` removes the candidate after checking its definition. The existing profile, Leaderboards and scoring tables retain their definitions and data.

The card publishes Overall-contribution points per game. Its global rank comes separately from that game’s own Leaderboard rules. Career, Flag Quiz and Airport count the catalog joins for rank. Flag Quiz uses score and longest streak for its rank and last completion time only to order the limited response. Career and Airport use profile ID to break score ties. The nine progress-based boards use score, best streak and auth ID for rank ordering inside PostgreSQL. Guess the War requires a nonblank username. The two Mumla boards rank solved words. The separate Swedish streak remains the card statistic. Football’s `registered_scores` is the football-only projection of the guarded `sport_scores` view.

The rank query counts rows ahead of the target instead of sorting every player's rank. It groups Overall contributions once, counts Swedish wins directly from the guarded combined live/archive view, and skips leaderboard work for games without target points. The existing stats functions supply only the public target’s streaks. The card returns SQL NULL when the existing public profile returns NULL, including for players without scored games.

## Local reproduction

Use a fresh isolated PostgreSQL 17 cluster and a disposable database called `disco_public_card_test`. The private package includes the prior history fixture, the approved vocabulary revision and the CSV 98 leaderboard definitions under `local/`. Create the test `service_role` role if absent. Load the three files in that directory in numeric order, then `01_public_player_card.sql` and `test_local.sql` with `ON_ERROR_STOP=1`. The test explicitly checks the database name. It commits synthetic fixtures there so the read-only verifier can compare them, then runs `02_verify.sql`. Run `local/03_explain.sql` on those fixtures before testing `90_rollback.sql`.

Local results on PostgreSQL 17:

- 260 matching checks against the exported Leaderboard RPCs from ten cards. All 26 games had verified non-null ranks. No gated calls.
- Covered equal points, differing and equal streaks, profile and auth ID tie-breakers, profile-less Flag entries, unscoped completions, a Capitals rank of 106, guests, missing progress, the Guess the War name requirement, zero-score privacy, self and viewer comparisons, and explicit role grants.
- The guard rejected a changed Flag Quiz definition. Rollback removed only the candidate RPC.
- Nested `EXPLAIN ANALYZE` showed the shared score aggregation and one-time guards for catalog scans. In one synthetic run the aggregate query took about 2.8 ms and the full RPC about 14 ms. Production data volume and latency were outside the test.
