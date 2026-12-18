# Profile redesign · data and verification

## Data contract

- All-time pts reads the signed-in user's own score from the existing Overall Leaderboard RPC, with explicit account matching. The known implementation aggregates game-specific lifetime scores and excludes guests. An absent score is displayed as unavailable. The production function definition has not been re-exported for this change.
- Historical point dates cannot be derived from cumulative totals. The local Countries, Football Stadiums and Vocabulary completion schemas have no timestamps. The Football Play-offs reference stores points/personal bests without an award timestamp. A player's last activity, a profile creation date and a dictionary calendar date cannot stand in for the time a point was earned.
- Games tried requires distinct real play attempts, including attempts that earned zero. A count of games with points or a progress row created on visiting the page is insufficient.
- Run 00_readonly_inventory.sql first for the current function definitions and time/account columns. Review all score sources against the current Overall implementation. A complete deployment needs data mappings or prospective capture at authoritative scoring and participation boundaries. Do not infer missing activity or backfill guessed dates.
- The separate candidate SQL requires private, reviewed source adapters. point_events(user_id uuid, earned_on date, points int) must represent positive earned points dated in UTC and deduplicated at the scoring boundary. attempts(user_id uuid, game_id text) must represent actual gameplay. coverage(points_complete_from date, attempts_complete boolean) has exactly one row. The date is the first UTC day with all-game coverage. Only set attempts_complete when all relevant history is covered. These adapters are deliberately absent while coverage is unverified.
- Weeks start Monday in UTC. Weekly rank compares positive point totals among registered players using shared rank for ties. Guests have no public weekly rank. Both day streak and the calendar use days with at least one earned point. A zero-point day in progress does not break yesterday's streak. If a streak touches the first documented day, its true length is unknown. A calendar with incomplete history is unavailable, rather than marked as 28 non-play days.
- No OAuth, name generation, public player RPC or account records were changed. Initials, editor defaults and Leaderboard label use the registered profile username only. An existing public display name might have previously been chosen as a real name. Settings retains logout, account deletion and support.

## Tests

- Chromium 320, 390 and 1280 px in an isolated HTML shell with the actual profile scripts and stylesheet. Fixture account and scores only. Tested registered profile, guest, logged-out view, unavailable data, 28 accessible buttons, click status, name editor and cancel, Settings and opening/cancelling the deletion confirmation. No account writes.
- PostgreSQL local fixture verified UTC calendar, registered rank, distinct attempts, zero-point current-day rule, incomplete coverage and unauthenticated access denial. Candidate is not ready to install until source adapters are reviewed.
- Existing game-frame regression and JS syntax checks passed. Physical Safari and actual deployed Supabase were not tested.

Screenshots show simulated accounts; numeric examples in the screenshots are not included in the product. No merge, deployment or production SQL.
