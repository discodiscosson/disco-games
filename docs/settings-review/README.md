# Settings review

| Viewport | Light | Dark |
| --- | --- | --- |
| 390 × 844 | [Mobile](mobile-light.png) | [Mobile](mobile-dark.png) |
| 1280 × 920 | [Desktop](desktop-light.png) | [Desktop](desktop-dark.png) |

Screenshots use a simulated account. Settings uses the existing display-name RPC, verified account metadata, local sign-out and confirmation for account deletion. Displayed initials are derived from the public name. Country is read from the existing profile. Theme is stored under `disco-games-theme` in the current site's browser storage and applied in the document head.

## Backend review

| Setting | What would be needed |
| --- | --- |
| Edit avatar | An authenticated preference stored with the account, with allowed values and a defined public representation. |
| Edit country | A supported authenticated write limited to the caller's country. The current shell API allows the profile read and display-name RPC. Confirm a current production update contract before enabling edits. |
| Show me on leaderboards | An authenticated server preference enforced by per-game, weekly and overall Leaderboards and public profile lookup. Review rank recalculation, cache invalidation and any other public surfaces before exposing the switch. |
| Download my data | An authenticated export that verifies the caller, collects only that account's data and excludes secrets, protected answers and other players' data. Contact and privacy links remain available. |

## Verification

- Isolated Chromium on mobile and desktop. Loaded all 26 game entry pages, Home, Categories, Leaderboard, Profile, Settings, FAQ and the legal pages in both themes. Checked viewport overflow, contrast on visible text, theme persistence across navigation and reload, and the theme script under each page's content security policy.
- Tested the logged-out view, guest session and Google account UI with simulated account data, including display-name save, sign-out and the account-deletion confirmation guard. The browser test blocked external requests. Live accounts and live gameplay were outside the test.
- Ran the Vercel build command locally, including generated Play-offs pages and the shared game frame checks.
- This review branch disables automatic Vercel deployment. [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration#gitdeploymentenabled)
