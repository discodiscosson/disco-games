# Tango

Daily two-symbol logic puzzles: Normal 6×6 and Hard 8×8. Equal numbers of stars and disco balls in every row and column; no three identical consecutive symbols; = requires matching neighbors, × requires different neighbors. No additional uniqueness-of-rows rule. Fixed clues cannot be edited. The game has its own sticker, one Daily card, separate mode drafts and streaks, one shared leaderboard, and one point per solved mode. Reset at 00:00 Europe/Stockholm.

The private release candidate contains 730 original boards per mode, independent exhaustive uniqueness and symmetry checks, basic and advanced line-pattern deduction verification, guarded SQL installation and rollback, and a disposable local PostgreSQL smoke fixture. Normal: all solved with basic balance, triple and link deductions. Hard: basic deductions leave 8–60 unfilled cells; all solve through line-pattern deduction without guesses. Human playtesting is still required.

Run `node scripts/check-tango-state.cjs` for the isolated mocked state test. Browser regression fixtures and shared frame checks are updated but have not been executed. No PostgreSQL execution was available in the implementation environment. Before production, run the private kit's isolated local smoke test, production read-only preflight, browser and OAuth tests, concurrency/actual ranking integration checks and backup. Never commit the private bank, generator seed, solutions, or private SQL.

The private ZIP is delivered separately. Keep this PR in draft and do not deploy until the database and UI gates pass.