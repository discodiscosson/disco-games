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

## Dark mode during play

- **Chromium and WebKit passed** at 390 × 844 and 1280 × 844. The mobile WebKit run used iPhone emulation. No physical iPhone was used.
- Played all three Play-offs games against simulated RPCs. Checked active and completed picks, the bracket, progress and standard and perfect results. Completed picks used dark ink on the original lime green in both browsers.
- Played Flag Quiz through incorrect, correct and server-timeout responses using the in-game keyboard. Checked pressed keys, suggestions, answer feedback and the filter dialog. The current game handles a server timeout with “Round unavailable”; a separate fixture covers the shared “Time’s up” style and timer bars through the actual Flag Quiz, Career and Airport stylesheets. No timer or timeout behavior was changed.
- Played Mumla SWE and ENG through all three tile/key colors and the word-details dialog. Rendered Capitals, Football Stadiums and both vocabulary games with feedback fixtures. Checked Leaderboard podium/rows and the calendar’s played, idle and unknown states using synthetic data.
- Checked computed foreground/background contrast for text in the tested game states. State palettes now live with the rules that paint those states. `theme.css` provides shared color values before each game's stylesheets load.

Run the shared build checks, then `node scripts/check-dark-rounds.cjs chromium` and `node scripts/check-dark-rounds.cjs webkit` with Playwright and the two browsers installed. The fixture blocks external traffic. It uses no production session or game data.
