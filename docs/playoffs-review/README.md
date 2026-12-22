# Play-offs review redesign

Shared Football, Hockey and Basketball UI. No changes to the game RPCs, database or one-point-per-perfect-edition rule. Replay starts the full edition, not only the incorrect picks. Next and Random stay in the current tournament.

Audited read-only production export: football_playoffs.snapshot includes winner, historical_teams, score, legs and note only when run.finished is true. sport_choose and sport_revise compare the selected string to the same winner field. Result coloring checks that the individual verdicts exactly reproduce the server's aggregate points. The historical matchup is kept separate from predicted participants. Existing score and note are displayed verbatim as text, with no fabricated penalty score or venue. The increase field controls the new-point message. No database migration or answer catalogue is needed.

Dates, venues, groups, seeds/conferences and verified club palettes are not exposed by the unfinished snapshot and remain deferred. National teams use country emoji, unmatched/historical teams use a neutral emblem. No new answer data is shipped to the browser.

Run node scripts/check-playoffs-review.mjs, build-playoffs-pages, check-game-frame, and real 320/390px tests with signed-in and guest runs for all three sports before production merge. Verify replay, navigation, same-round edits, completion and existing points.
