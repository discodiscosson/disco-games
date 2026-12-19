# Profile calendar points

The calendar keeps 28 UTC days in the existing grid. A played day shows a bold black total derived from the private point history. A day before complete coverage can show a verified minimum with `≥`. A confirmed active day with an unavailable total stays green and empty. Covered inactive days are white and empty. Unknown dates remain dashed. The description beneath the grid is updated on hover, focus and click.

The private SQL package updates the existing account-bound `disco_profile_activity()` function. It uses the same dated `point_events` and complete-coverage view as Best day. It adds only the caller's positive per-day totals and preserves the existing activity dates, coverage and summary fields. It does not expose event timestamps, IDs or other players' totals.

Apply the private migration only after checking the read-only preflight against the reviewed Profile function and views. Run verification after approved application. Rollback restores the prior function body. The frontend works with the prior snapshot, displaying confirmed activity without numbers.

PostgreSQL 17 verified the 26-game total, UTC boundaries, incomplete and earlier coverage, history exclusion, same-account scoping, unchanged existing fields and rollback. Chromium and WebKit passed on 320px mobile and desktop in light and dark mode. The browser test checked partial and exact totals, keyboard focus, hover, click, unavailable values and an unclipped five-digit total. Automatic deployment is disabled for this branch.
