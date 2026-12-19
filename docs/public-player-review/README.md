# Public Player Card review

| Viewport | Light | Dark |
| --- | --- | --- |
| 390 × 844 | [Mobile](mobile-light.png) | [Mobile](mobile-dark.png) |
| 1280 × 844 | [Desktop](desktop-light.png) | [Desktop](desktop-dark.png) |

Screenshots use synthetic scores. The live catalogue defines game names, categories and category colors. Only a sole category leader earns a specialist label. The card counts **Games scored** and labels Mumla’s **current Swedish streak** in days. Best run uses the existing public best-streak fields where meaningful.

## Backend review and release order

The [separate SQL review](sql/README.md) contains preflight, migration, verification, rollback and a local test fixture. The additive RPC supplies exact global ranks for all 26 games using the CSV 98 definitions. Rank is independent of Overall-contribution points where the existing board applies a different qualification rule. Players with no points retain the old unavailable result. The public response adds no auth IDs or private activity history. [Existing legacy privacy finding](legacy-privacy.md)

Before release, run the read-only preflight and review the guarded SQL. After authorized installation, run the read-only verifier. It compares every game with its existing Leaderboard’s own rank before the returned entries limit.

## Verification

- Local PostgreSQL 17 matched 260 comparisons across the 26 exported Leaderboards. The tests included tied positions, rank 106, catalog eligibility, missing progress, guests, scoreless profiles, comparison scoping, definition drift and rollback. See the [SQL report](sql/README.md#local-reproduction) for the execution-plan result.
- The unchanged frontend passed Chromium and WebKit at 390 × 844 and 1280 × 844 in light and dark mode. Browser fixtures checked comparison with another player and with oneself, guests, retry and unavailable profiles.
- Automatic deployment is disabled for this branch. Production was not changed.
