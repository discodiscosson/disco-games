# Public Player Card review

| Viewport | Light | Dark |
| --- | --- | --- |
| 390 × 844 | [Mobile](mobile-light.png) | [Mobile](mobile-dark.png) |
| 1280 × 844 | [Desktop](desktop-light.png) | [Desktop](desktop-dark.png) |

Screenshots use synthetic scores. The live catalogue defines game names, categories and category colors. Only a sole category leader earns a specialist label. The card counts **Games scored** and labels Mumla’s **current Swedish streak** in days. Best run uses the existing public best-streak fields where meaningful.

## Backend review and release order

1. Run [00_preflight.sql](sql/00_preflight.sql) read-only. Compare the deployed per-game eligibility and sort definitions with the reviewed versions. The current candidate provides global game rank for Capitals, Countries, Football Stadiums, Football/Hockey/Basketball Play-offs, What? and Va?. The other 18 game ranks render as unavailable pending the missing definitions. Mumla’s boards require their own ranking definition and must not be ranked by wins simply because wins count toward Overall points.
2. After approval, apply [01_public_player_card.sql](sql/01_public_player_card.sql). Its guard checks the reviewed Overall and public-profile definitions. If a definition differs, review the installed SQL before updating the guard. The transaction adds one stable read RPC. The server looks up an opaque public ID and derives the comparison viewer from the authenticated session. It returns published identity fields and game statistics, plus the caller’s own score summary when applicable. It never uses the private activity ledger. The existing public-profile and completion-star endpoints keep their contracts.
3. Run [02_verify.sql](sql/02_verify.sql). Confirm the sample has rows and its Overall ranks and totals agree. The frontend falls back to the existing public endpoint if PostgREST reports the new RPC missing. This fallback provides public identity and available game scores. Exact ranks, specialist where coverage is incomplete, Swedish current streak and comparisons require the new payload.
4. [90_rollback.sql](sql/90_rollback.sql) removes the added RPC. Revert the frontend independently if necessary. Neither operation modifies game records.

The new card reads its data in one RPC on the normal path. Each scoring source is grouped once within that request. Per-game ranks use all eligible qualifying records for the verified boards, including players outside the returned top entries. Zero scores come from the complete catalog mapping in the new RPC. Missing values from partial responses stay unavailable.

## Verification

- Chromium and WebKit passed on both viewports in light and dark mode. The test covered all 26 rendered rows, tied categories, zero and missing scores, long display names, comparison with another player and with oneself, guest and signed-out states, unavailable profiles, retry, and anonymous and authenticated request handling. All browser requests were intercepted.
- Isolated PostgreSQL 17 verified the 26 scoring sources, agreement with Overall points and rank, tied positions, a game rank beyond the top 100, current Swedish streak, viewer scoping, zero scores, public response keys, role grants and rollback. The fixture used the approved profile-history test schema and vocabulary ranking revision.
- The Vercel build command and shared game regression checks ran locally. Automatic deployment is disabled for this branch. No production migration ran.

To reproduce the browser check with Playwright installed, run `node scripts/check-public-player.cjs chromium` and `node scripts/check-public-player.cjs webkit`. For PostgreSQL use the approved profile-history `test_fixture.sql`, its `03_vocabulary_leaderboards.sql` and the candidate `01_public_player_card.sql` in a fresh local database. Then run [test_local.sql](sql/test_local.sql) and the rollback.
