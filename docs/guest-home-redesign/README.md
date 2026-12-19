# Guest Home redesign

Guest Home follows the approved HomeGuest reference for signed-out visitors and anonymous players. The existing personal Home serves registered players, including the compact Mumla cards. During account verification the shell shows a neutral loading state.

The page includes a random choice from the current guest-enabled catalogue, Quick start links, both Daily Mumla languages, all seven categories, the global weekly leaderboard and the existing legal footer. It uses the shared dock. The quick links and random pool point to existing game entries. No new game or guest round is started by loading Home.

Guest Home uses the existing Overall weekly leaderboard and reads the private Home snapshot only for a verified anonymous session. It preserves ties and has explicit empty, unavailable and network-error states. Both Google buttons use the existing sign-in flow. The anonymous path keeps the verified guest session for linking and uses the existing conflict flow for an existing Google account. A completed Home sign-in returns to Home. A successful explicit sign-out returns to Guest Home.

## Verification

- Chromium and WebKit at 320px and 1280px in Light and Dark mode. The local guest tests cover signed-out and anonymous visitors, registered Home, no layout overflow, shelf scrolling, random selection and routes, both Mumla links, saved guest status, ties, empty and unavailable weekly results, network failure and stale responses.
- Simulated Google OAuth callbacks exercise the existing home sign-in and anonymous link path. The anonymous callback retains the guest account identity and saved game status in the fixture. The test does not contact Google, Turnstile or Supabase.
- Existing personal Home and shared game-frame checks pass. No database migration or deployment is required. Automatic deployment is disabled for this branch.

## Screenshots

Synthetic test data.

- [Signed out · mobile light](images/signed-out-320-light.png)
- [Returning guest · desktop dark](images/returning-guest-1280-dark.png)
- [Registered player · mobile dark](images/registered-320-dark.png)
