# Profile and settings

Profile shows the verified Supabase account's creation date and the
existing username and country when available. Visitors can open the legal
links and settings without a session. Guests can see their own progress and
link Google. Registered users with an existing profile row can save a
username of up to 40 characters and set or clear their country. The shell
updates only changed fields in that row. It does not insert profile rows.

## Existing progress sources

| Game | Identified count | Longest streak |
| --- | --- | --- |
| Guess the Career | Distinct `completed_players.player_id` for the verified user | `profiles.longest_streak` |
| Flag Quiz | Distinct `flag_completed.flag_id` for the verified user | `get_my_flag_rewards().longest_streak` |
| Guess the Airport | Distinct IDs in `ap_my_progress().completed` | `ap_my_progress().longest_streak` |

The shell reads server records. It omits missing streak values and shows
a retry for failed reads. Current streak, achievements, language, and
Mumla and Ultimate Season statistics are outside this scope.

Private requests use the access token of the verified session that
started them. Table reads and updates filter by that same user ID.
The shell clears private UI state on account changes and logout, aborts
obsolete progress reads and ignores late responses. The client-side
filter is supplementary. Before live use, verify table grants, RLS
policies for SELECT and UPDATE, and both RPC bodies and grants in the
approved environment. Confirm guest-read behavior, that the RPCs derive
identity from the calling token, and that direct requests with another
user's ID fail. Check that the existing table permits updates only to
intended fields and that a null country is supported. Exercise allowed
and denied writes using test users. Preview keeps the existing Auth
isolation and requires a separately approved test backend.

## Shared account deletion

The production database definition and foreign-key inventory were reviewed, and a transactional dry run returned 36 PASS results covering representative rows for all 24 games, profile, auth account, saved decks and linked Mumla history/erasure receipts. The test used two synthetic registered accounts and rolled back. It did not perform a live browser deletion or seed actual Google identities.

The new profile exposes Delete account in Settings and below statistics for the verified active account. The separate confirmation requires the exact text DELETE and identifies the account. The only new write is the authenticated, no-argument public.delete_my_account RPC, bound to a freshly verified token for the confirmed account. Preview stays read-only. On confirmed success the deleted browser session is cleared without touching a different active account, and the auth SDK reloads. Unconfirmed requests are not retried automatically. The policy links to the new profile instead of legacy clients. A disposable-account browser test and verification of real OAuth session revocation remain release checks.
