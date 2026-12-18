# Auth and release checks

The shell reuses the Auth project and public browser key already in the
production homepage. The pinned Supabase JavaScript SDK is loaded with
Subresource Integrity. The browser validates the current user with Supabase
before loading a profile filtered to that user's ID. See [Profile and settings](PROFILE.md)
for private reads and scoped profile updates. The shell performs no
game-progress migrations.

## Session compatibility

On HTTPS `www.disco.games`, the SDK reads and writes the same storage key
and numbered URL-encoded `.disco.games` cookies as Career, Airport and
Flag Quiz. Sign-out uses Supabase's local scope, covering the current auth
session while leaving other devices signed in. Existing game tabs may keep
UI state until they recheck or reload the session. Other origins use
origin-local session storage in localStorage. Mumla remains separate.

Google returns use PKCE. The verifier and the expected guest ID stay in the
initiating tab's sessionStorage. Google API tokens are dropped before saving
the Supabase session. The callback completes against the same
path, removes OAuth parameters, and returns to `#profile` when no application
fragment is present. Implicit token fragments are discarded. Guest accounts
use `linkIdentity` and must keep the original ID. If Google is already linked
to another account or the attempt fails, the shell leaves the guest session
in place and asks the player to try again. It does not merge accounts.

## Remaining security work

The shared cookies are Secure and SameSite=Lax. Compatibility with the
existing browser clients requires JavaScript access and parent-domain scope.
An XSS issue or takeover on a sibling host can expose or overwrite shared
sessions. Review every sibling host and concurrent token refresh before
production. Browser locks and auth broadcasts are origin-scoped. Test
switching games, two open tabs, refresh races and logout. Moving to HttpOnly
host-scoped cookies would require a coordinated session design across the
games. The current branch makes no such migration.

Check that profiles RLS limits user access appropriately and that only a
publishable or anon key is present in the browser. Restrict redirect entries
to exact origins and paths. Keep Google client secrets in Supabase's provider
configuration.

## Manual setup for a live test

1. **Supabase.** Use an approved test project with the same Auth settings and
   profile schema when exercising account creation. For that test copy,
   set the public URL and public key in `auth.js` and the matching
   `connect-src` in `index.html`. In **Authentication → URL Configuration**,
   add the exact return URL, for example
   `http://127.0.0.1:8000/mobile-shell/` or
   `https://<stable-preview-host>/mobile-shell/`. Keep the existing Site URL
   and all game redirects. For the eventual root deployment use
   `https://www.disco.games/`. In Authentication settings verify that
   anonymous users and manual identity linking are enabled where needed.
2. **Google Cloud.** In the existing Google OAuth web client's settings
   verify that the Supabase callback shown under the Google provider is an
   authorized redirect URI. It normally ends in `/auth/v1/callback` on
   the Supabase host. The app URLs above belong in Supabase's redirect
   list. Verify Google test-user access where the consent screen requires it.
3. **Vercel.** When ready for a live preview, use the existing Vercel project,
   an approved development branch and a stable preview hostname. Keep the
   repository root in scope so `/menu.js` and the legacy public pages remain
   available. Leave the production branch and domain settings intact.
   Preview and localhost verify the OAuth round trip in isolation.
   Cross-subdomain cookie compatibility requires an approved test setup
   with the intended shared hostname boundary and test users.
4. **Acceptance.** Use a returning account with known progression and a
   fresh guest with known progression. Record the user ID and progress in
   the game before sign-in, then check after Google linking, reload, game
   navigation, refresh and logout. Verify cancelled OAuth, a denied profile
   query, expiry, and offline behavior. A successful local browser test
   with mocked endpoints covers app behavior. Real Google, Supabase and
   game compatibility still require this live check.

The default branch configuration disables Auth on localhost and on non-production
hosts before creating a Supabase client. The legacy homepage also skips its live
Auth and ranking initialization on those hosts. This keeps preview browsing
separate from production Auth. Public play links still open the production games
on their own origins. For isolated end-to-end testing, point a test copy of the
shell at an approved non-production Supabase origin as described above. No
configuration change is needed for an iPhone layout test.

## Local verification

Chromium with the pinned SDK and intercepted responses exercised sign-in,
read-only profile, logout, guest identity preservation, rejected guest
replacement, cancelled OAuth, callback cleanup, network retry, expiry
and storage isolation on localhost. No calls were sent to Google or the
production Supabase project during these tests.

## Guest linking safeguards

The production guest sign-in control uses `linkIdentity` with a separate, tab-local PKCE storage key. Only the authenticated Google identity authorization endpoint is added to the shell's restricted fetch allowlist. The callback validates the original guest ID, Google identity, and refreshed permanent session before saving shared cookies. Legacy account-switch callbacks are rejected. No progress tables are migrated or merged. Existing Google accounts cannot absorb guest progress in this flow. Live Google linking and per-game progress/leaderboard verification remain release checks.

## Existing Google account fallback

If a validated guest-link OAuth callback reports `identity_already_exists`, start a second, isolated PKCE OAuth sign-in. Verify the original guest is still the active account and verify the returned permanent Google user before replacing shared cookies. Reject a newly created account in this fallback, cancellation, stale attempts and changes to the active guest. Guest and registered progress are never merged, and no records are deleted. The second OAuth step can require selecting the same Google account again.

## Direct guest sign-in

The shared guest header link now opens a one-shot `guest-sign-in=1` route that verifies the active account and starts the existing Google guest-link flow automatically. No Profile click is needed. The intent is removed before OAuth starts; the return path is restricted to catalog game URLs and local shell hash routes. The linking, existing-account fallback, and account-data protections are unchanged. If starting OAuth fails, the intermediate page offers a return link and Profile as a recovery route.
