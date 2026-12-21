# Sudoku

Sudoku uses the shared game frame, account session, guest verification, and point ledger. A new 9 × 9 puzzle opens Monday at 00:00 UTC. Entries and notes accept duplicates. Only Submit checks the whole board, entirely on the server. Incorrect submissions leave the grid in place. Correct submissions lock the board and atomically award one point for that account and week.

Drafts and undo history are saved locally per account and week. Verified sessions also sync digits, notes and completion to Supabase. Unsigned drafts follow a newly verified guest session or the Google OAuth return initiated from Sudoku. A saved account board takes precedence, and the unsigned draft stays on the device. A revision check detects a newer board on another device. Signed-out players can work on a locally saved board and need a verified guest or registered session to submit. Linking to a new Google identity keeps the existing guest UID and progression. Public positions follow the same registered-account eligibility as the other boards.

The private SQL package contains preflight, versioned migrations, 104 weeks of givens, and local verification scripts. Solutions stay on the server. The generator is reusable for later batches. The app expects the reviewed backend to be installed before deployment.

## Tests

- PostgreSQL 17 verified 104 consecutive and uniquely solvable puzzles, the UTC year/week boundary, revision and stale-week checks, wrong submission, verified guest isolation, Overall and individual rankings, Home, public profiles, the private Profile activity total, and skipped-week streaks. Pre/post data dumps matched for existing records, including the 26 prior point catalogue entries.
- Two simultaneous valid SQL submissions recorded a single point.
- Chromium and WebKit fixtures verify keyboard entry, duplicates without feedback, notes, undo, erase, submission, reload, guest creation, account isolation, direct Google return, and guest identity linking. Home tests cover rollover for signed-out and returning players. The board and submit controls fit at 320px and 390px. Desktop and both color themes were checked.
- The regression runs use synthetic accounts and intercept network requests. No real Google or Turnstile session was used.

## Screenshots

Synthetic example puzzle.

- [Mobile · light](images/sudoku-390-light.png)
- [Mobile · solved in dark mode](images/sudoku-solved-390-dark.png)
- [Desktop · dark](images/sudoku-1280-dark.png)

## Sudoku Hard (#109)

The segmented control shares one grid, input handlers and URL. Ordinary Sudoku remains the default. Hard uses separate weekly state and write RPCs, local drafts and revisions. The two modes contribute one point each to the same Sudoku leaderboard and Overall. Weekly streaks stay separate. Deploy only after the private backend package has been reviewed and installed.

### Difficulty check

Run the generator privately with --hard and a fresh private seed. Never commit generated SQL. The solver enumerates up to two completions and accepts only a single solution. A second pass repeatedly applies naked singles, hidden singles, locked candidates and naked pairs until no more candidates can be removed. The grade is the number of cells still ambiguous at that fixed point.

Of the original 104 grids, 100 reduced completely and the largest residual was 38. The first 104 Hard grids all had 40–54 unresolved cells after the same pass. This measures the limits of these techniques, not individual solve time. A PostgreSQL trigger independently checked each grid before insertion.

### Local tests

Run scripts/check-sudoku.cjs with Node and Playwright, optionally passing webkit. The fixture uses different grids for Normal and Hard. It verifies both drafts after a Google return in Normal and guest verification in Hard. It covers switching during an in-flight write, returning from sign-in, guest isolation, keyboard input, both submissions and Monday rollover. No scheduled puzzle appears in these images.

[Mobile](images/hard-390-light.png) · [Solved](images/hard-solved-390-dark.png) · [Desktop](images/hard-1280-dark.png)
