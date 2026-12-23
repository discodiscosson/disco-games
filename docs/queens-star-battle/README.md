# Queens Star Battle

One game, two independent daily puzzles. Normal uses the existing 7×7 schedule. Hard uses 9×9 with nine regions. Both use one disco ball per row, column and region, with no touching even diagonally. Each mode earns one point once per day towards the same leaderboard and Overall. Streaks are separate.

## Clock and release

Both puzzles reset at midnight in Europe/Stockholm. The established internal day key is the local calendar date minus one day. Normal #1 on 23 December 2026 therefore has key 2026-12-22. The next reset is local midnight on key + 2 days, including 23 and 25 hour days. Use server timestamps. Hard #1 starts on activation day and can have a different number.

Only the current layout and caller's progress reach the client. Keep schedules, generator and migrations private. Run read-only production checks before approving installation and verify the backend before enabling the UI.

## Difficulty audit

Each private bank contains 730 layouts. A separate verifier checks orthogonal connectivity and rejects repeated layouts under rotations, reflections and region relabeling. It enumerates valid column choices row by row, excluding used columns, used regions and touching pairs. Exactly one complete placement must survive per layout.

A second check proves a deduction path without guessing. For each row, column or region, remove any cell incompatible with every candidate in that unit. Repeat to a fixed point. All 730 Normal layouts finish here.

When stuck, consider two units together. List compatible pairs of remaining candidates, allowing the same cell to satisfy both units. Eliminate a cell if no such pair can coexist with it. Apply these eliminations together and return to single-unit deductions. Of 730 Hard layouts, 704 require one paired pass and 26 require two. None finish with single-unit deductions alone. Other solving strategies may be easier. Sample both grades with human players before release.
