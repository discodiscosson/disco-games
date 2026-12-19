# Public Player Card — Best day

The Public Player Card shows Best day alongside Overall and Games scored. The category specialist badge and Swedish Mumla streak tile are removed. Strongest categories, Game by game and Compare with me keep their existing behavior.

The card RPC adds only `best_day_points` and `best_day_complete_from`. It sums earned points by UTC date from the existing private point view and selects the highest daily total from complete coverage through today. Undated rows and historical Mumla puzzle days do not count as earning dates. With available coverage and no earned points, the card displays zero. Missing or future-only coverage displays an unavailable state. The visible caption gives the start date and is linked to the statistic for assistive technology.

The private SQL package is based on the verified installed PR #44 function. Its guards check that function and both private views. Review `00_preflight.sql` before applying the migration. `02_verify.sql` compares the result for a sample against an independent daily aggregation. `90_rollback.sql` restores the verified PR #44 body.

PostgreSQL 17 passed cross-game totals, UTC boundaries, incomplete coverage, zero, historical exclusion, What?/Va? best runs, comparison and rollback. Chromium and WebKit passed on both viewports in light and dark mode. Automatic deployment is disabled for this branch.
