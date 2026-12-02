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

## Account deletion investigation

The published Career, Airport and Flag Quiz clients call
`delete_my_account` in the same Supabase project. This identifies a shared
entry point. Its deployed definition, ownership, grants, dependencies and
foreign-key cascades were unavailable for inspection. It is not yet possible
to say which game progress, profile rows, rewards, streaks, challenges or
leaderboard entries it removes, or when credentials are revoked. Mumla calls
a same-named endpoint in a separate project. Ultimate Season's deletion
scope is unverified. Do not promise that deleting from one game covers
the others. The current policy's per-game deletion description should be
reviewed against the shared account model before a 2.0 deletion control
ships.

Before exposing deletion, review the deployed function and cascades,
verify account ownership and recent authentication requirements, then
run a test-only deletion with known data in all applicable games. Check
session revocation, retries, retained records and the backup/retention
policy. Report the scope in the confirmation UI. This stage added no
deletion control and performed no deletion calls.
