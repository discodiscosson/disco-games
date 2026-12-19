# Games library redesign

The shared dock calls the catalogue Games. Existing `#categories`, category and subcategory bookmarks resolve to the equivalent `#games` route. Home, Guest Home and existing game-back buttons open the library. Categories keep their existing icons, counts and tags.

- The catalogue and local search cover all 26 titles. Default order follows the catalogue. A–Z and Daily work for everyone. Progress sorting and Not played appear when the signed-in snapshot supports them.
- Daily Mumla uses the same status rules and countdown formatter as Home. Public puzzle information and verified private progress share one read-only snapshot. Registered players also use the existing Profile API for the untried count when complete history is available.
- Status distinguishes confirmed play, including zero-score attempts, from verified unplayed games and unknown history. Catalogue counts come from the snapshot or existing completion data. The library uses the same completion rules as Leaderboards. New labels use optional `newRelease` metadata in the central catalogue.
- Popularity, playtime estimates, best runs and game ranks have no trusted catalogue-wide source in the snapshot. The library displays the verified information it receives. The branch requires no SQL migration.

## Verification

- Chromium and WebKit at 320px, 390px and 1280px in Light and Dark mode. Covers all game links and icons, categories, tag filters, search, reset, sorting, Show more, Daily Mumla, verified progress and completion, no-score attempts, account transitions, stale responses, failed requests and legacy routes.
- Chromium Home, Guest Home, Profile calendar and Leaderboards regression suites plus the shared game-frame checks.
- Account, season and game progress in the test fixtures are synthetic. Automatic deployment is disabled for this branch.

## Screenshots

- [Signed out · mobile light](images/signed-out-390-light.png)
- [Returning player · mobile light](images/registered-390-light.png)
- [Returning player · desktop dark](images/registered-1280-dark.png)
- [More categories · mobile light](images/categories-390-light.png)
