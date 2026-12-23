# Last 4 weeks: points by game

Both own and public profile calendars use the same accessible day buttons. Hover or keyboard focus previews a played day, clicking pins/toggles it, tapping outside or Escape dismisses. Only a selected day is requested, and results are cached for the current calendar render. Mumla's two languages are combined under the current catalogue title. Existing date totals and color states are unchanged; partial coverage is labeled, and unavailable or unmatched breakdowns never fabricate game points.

## Deployment

This branch is not automatically deployed. Run 00_preflight.sql in the production SQL Editor and inspect the current point view, activity function and public-card eligibility. Confirm the point view exposes user_id, game_id, earned_on, points, matches the calendar's source, and the public-card resolver matches the migration. If any assumption differs, stop. The migration adds one STABLE read-only RPC with a 28-day UTC limit and the existing opaque public profile identifier. It does not expose raw ledger rows, identities, or guesses, and does not change scoring, activity or rankings. Run 01_add_day_breakdown.sql and 02_verify.sql only after review. All six verification fields should be true. Test own and public profile popup in light/dark mode and on touch/desktop; compare exact-day sums and incomplete-day labels. Rollback removes only the new RPC; the frontend degrades to unavailable when the endpoint is absent. Do not merge until database and browser checks pass.

Automated tests: node scripts/check-profile-day-breakdown.cjs (isolated fixture; no real API calls).
