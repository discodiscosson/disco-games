# Team Colors

The route is `/play/team-colors`. A valid `?league=nba|nfl|nhl|mlb` takes precedence over the last successful selection in this tab. The first visit defaults to NBA. Only rankings have a combined filter.

## Database rollout

Install the private Team Colors v3 package after v2 and before releasing the UI. Run the entire `dry-run.sql` and check for the rollback confirmation. Then run `migration.sql`. Stop on any guard failure and compare the installed definitions. The permanent package preserves the existing leaderboard function and inserts a guarded branch for the new selections. It does not backfill scores or timestamps.

* The four league keys remain the only persisted scoring keys. Home and public player snapshots are folded once. The combined best run uses the maximum. A league rank is never shown as the combined rank.
* The game uses `tc_all_names`, `tc_start_round` and `tc_submit_guess`. The start response carries a list of clue names. The answer carries the full comma-separated names. The server removes revealing prefixes from clue labels. Scarf widths are illustrative and follow the order of the stored palette.
* An ambiguous place returns `ambiguous` without closing the round. The client keeps the suggestions open. Changing league starts the destination league without submitting an extra attempt.
* `disco_leaderboard_page` uses `team-colors` or the original league keys. All-time scores count completed teams. Week and month read the original point events and respect UTC coverage. Overall keeps its original implementation.
* The private scripts and team catalogue stay outside the static deployment. The local SQL fixture tests require a disposable PostgreSQL cluster.

## Checks

Run `node scripts/check-game-frame.mjs` and the Playwright suites under `scripts/check-*.cjs`. For example, `node scripts/check-team-colors.cjs webkit` exercises both themes, guest and registered sessions, ambiguous guesses, suggestions, results, Skip, empty Enter, switching, reload and completion screens. The default fixture intercepts all requests. A local adapter supplied as `DISCO_LOCAL_TC_FIXTURE` can replace synthetic gameplay responses with isolated database calls. Authentication remains simulated.
