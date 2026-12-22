# Play-offs review redesign

Shared Football, Hockey and Basketball UI. No changes to the game RPCs, database or one-point-per-perfect-edition rule. Replay starts the full edition, not only the incorrect picks. Next and Random stay in the current tournament.

Match-specific verdicts are rendered only for a complete and consistent finished server response (or all-correct/all-wrong aggregate). Incomplete mixed-score payloads show the selected bracket and an explicit note, never invented correctness or actual winners. Run the read-only preflight to establish the actual server result contract; date, venue, score, group, seed/conference and verified club palettes are deferred until data is audited. National teams use country emoji, unmatched/historical teams use a neutral emblem. No new answer data is shipped to the browser.

Run node scripts/check-playoffs-review.mjs, build-playoffs-pages, check-game-frame, and real 320/390px tests with signed-in and guest runs for all three sports before production merge. Verify replay, navigation, same-round edits, completion and existing points.
