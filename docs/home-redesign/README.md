# Home redesign

The page follows the approved HomeReturning reference, with the existing site navigation and legal links. What? is the featured game at launch. Change the central `homeFeaturedGame` configuration to switch the spotlight or mark a new release. Catalogue search and category links use the same list as the rest of the site.

- Day streak comes from private Profile. The greeting and Your week use the Overall weekly board, with a direct Global link. Account statistics reset immediately when the session changes.
- Today uses the installed Mumla puzzle days and sanitized saved play status. Countdown timestamps are produced by the backend and refreshed after rollover or a return to the tab. Separate clocks display independently.
- Continue uses the two strongest recent signals available for the current player. The snapshot orders verified point activity and recorded first attempts. Older known progress can fill remaining slots without a claim about when it was played. Catalogue totals come from live counts or existing completion data. The list identifies a continuing Play-offs run only when a saved pick exists.
- Discover games uses verified attempt coverage by game. Unknown history remains undisclosed and a complete catalogue of tried games can still be browsed.
- Home requests three read-only sources for a registered player, with one additional Flag board read when relevant. An unauthenticated visitor reads only the daily snapshot. No personal data is saved in a shared browser cache.

## Verification

PostgreSQL 17 passed the read-only status comparison, scoped account and guest access, both independent calendar clocks, availability, zero-score attempts, perfect Play-offs, preservation of saved state and rollback. Chromium and WebKit passed on 320px and 1280px in Light and Dark mode. The suites covered both Mumla cards in all four result states, a split rollover, local greetings, weekly links and availability, search, categories, authentication variants, aborting stale data and network failure. The existing Chromium Leaderboards suite and game-frame checks also passed.

The private SQL package is delivered separately. Run its read-only preflight against production before migration. The Swedish zone is verified in the database export as Europe/Stockholm. The live English clock definition is absent from the supplied exports and its zone still needs to be confirmed by preflight. The fixture uses Europe/London to exercise a separate reset. The page omits countdowns for any unsupported clock definition. No domain or Supabase changes were made.

## Screenshots

Synthetic fixture data.

- [Returning player · mobile light](images/returning-320-light.png)
- [Returning player · desktop dark](images/returning-1280-dark.png)
- [New player · mobile dark](images/new-320-dark.png)
- [Signed out · desktop light](images/signed-out-1280-light.png)
