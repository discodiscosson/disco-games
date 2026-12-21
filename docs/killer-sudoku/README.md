# Killer Sudoku

The game at `/play/killer-sudoku` uses the Sudoku module and styles, with a separate game ID, RPC namespace and local storage prefix. Each Monday at 00:00 UTC it opens Normal and Hard. Each solve adds one point to Killer Sudoku and Overall. Per-mode profile streaks count consecutive weeks, with the current week still available until Monday.

A draft carries its original cage layout. When a player signs in, the other mode's data waits for its own weekly state before validation. An existing account board takes precedence over an unsigned draft. Revisions detect concurrent writes.

## Puzzle quality

Run `python3 scripts/generate-killer.py /private/path/outside/repo/bank.json` with a fresh destination. Keep the output private. To reproduce a run, load the module with Python's runpy and call batch with the saved integer seed and 104. To grade an individual puzzle, run reduce_grid(cages) and reduce_grid(cages, True). Cage indices start at zero in row-major order.

The generator partitions solved grids into connected groups of one to three distinct digits. No cell is prefilled. The basic solver enumerates ordered combinations consistent with each sum and cell domain, removes unsupported candidates and applies naked and hidden singles in each row, column and box to a fixed point. The result counts unresolved cells. The advanced pass adds naked pairs and the rule of 45 for one to three remaining cells after removing complete cages from a unit. Hard requires at least 30 unresolved cells after the basic pass and zero after the advanced pass.

| Measure | Normal | Hard |
|---|---:|---:|
| Boards | 104 | 104 |
| Cages, range (median) | 36–41 (39) | 36–41 (38) |
| One-cell cages | 1–3 | 1–3 |
| Unresolved after basic pass, range (median) | 0 (0) | 63–80 (78) |
| Unresolved after advanced pass | 0 | 0 |

All 208 solutions differ even after normalizing digit labels and testing rotations and reflections. A separate PostgreSQL implementation derives a solution from the cages alone. Its reductions preserve every possible solution. It rejects stalled grids, requires all domains to be singletons and validates the final Sudoku, sums and distinctness. Each derived solution matched the generator. The grade measures techniques required by these solvers. Human difficulty and completion times still need playtesting.

## Browser checks

With Playwright installed, run the following against synthetic data.

```sh
node scripts/check-sudoku.cjs chromium --killer
node scripts/check-sudoku.cjs webkit --killer
node scripts/check-sudoku.cjs chromium
```

The tests intercept Supabase, OAuth and Turnstile. The layouts below come exclusively from scripts/killer-examples.json. The scheduled bank, seed, installation and rollback instructions stay in private storage. Review the SQL separately before release.

<img src="images/notes-320-dark.png" width="270" alt="All nine notes beside a sum">
<img src="images/sudoku-390-light.png" width="300" alt="Normal on mobile">
<img src="images/hard-solved-390-dark.png" width="300" alt="Solved Hard on mobile">

![Hard on desktop](images/hard-1280-light.png)
