# Leaderboards redesign

The hub defaults to All time and Global. By game exposes all 26 titles. The individual pages keep each game's existing All time scoring and eligibility. Routes and links to the games and Public Player Card remain in the shell.

The page API ranks before applying the page limit. Country selection ranks eligible players within the registered player's country. The weekly and monthly boards use verified dated points, UTC, Monday as the start of the week and the first day of the calendar month. The join and rank for This week Global match private Profile. Incomplete periods display an unavailable state. Tie groups stay in the list if a three-step podium cannot represent them.

Only the existing public player token, display name, country, placement and score are sent in entries or the caller's ranking objects. A legacy Flag Quiz placement can exist without a public profile. Such a link will show the existing profile unavailable state. Overall All time uses the existing completion award cache. The older public response identifiers in Career, Flag Quiz and Airport have a separately guarded redaction in the private SQL package. The old caller-only `me` response is preserved for compatibility.

## Verification

- PostgreSQL 17 with reviewed CSV definitions and synthetic data. Checked Overall plus all 26 original boards, distinctions between the Overall score and catalog-scoped scores, pagination beyond 100, country scopes, UTC coverage, Profile parity, shared ranks, account access, legacy redaction and rollback.
- Chromium and WebKit at 320px and 1280px in Light and Dark mode. Checked the first and later pages, awards, ties, switchers, private and public links, session states, long names, narrow layouts, retry and period availability. WebKit used a simulated phone viewport.
- Shared game-frame and generated-page checks passed.

## Screenshots

All screenshots use synthetic data.

| Leaderboards | Individual boards |
| --- | --- |
| [Hub · mobile light](images/hub-320-light.png) | [Flag Quiz · mobile light](images/flag-320-light.png) |
| [Hub · desktop dark](images/hub-1280-dark.png) | [Flag Quiz · desktop dark](images/flag-1280-dark.png) |
| | [Football Play-offs · desktop light](images/football-1280-light.png) |
| | [What? · mobile dark](images/what-320-dark.png) |

The backend SQL package is delivered separately. Run its read-only preflight against the target database after review. The frontend depends on the new read-only endpoint. Automatic deployment is disabled for this branch.
