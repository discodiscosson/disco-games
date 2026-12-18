# Privacy release checklist: new Google accounts only

Do not deploy a client-only masking workaround. Existing registered accounts, display names, IDs, scores and game history must remain unchanged.

Inspect the production Supabase profile creation trigger(s), OAuth identity linking and any game-side profile initialization before writing a migration. The definitions are not present in this repository. Implement a stable pseudonymous username for new Google accounts, including newly registered guests who link Google, without ever copying Google identity metadata into publicly readable fields. Preserve existing registered accounts on subsequent sign-ins and preserve guest progress and IDs. Keep disco_set_display_name available for explicit user choice; never regenerate a chosen name. Audit public profile/leaderboard RPCs and table grants for inadvertent exposure of real names or email.

Test direct new Google sign-up, guest-to-new-Google link, returning registered Google sign-in, guest-to-existing-Google fallback, repeated login/refresh, explicit rename and public reads as an anonymous visitor. Verify unchanged existing account rows and scores. No production migration should be applied until the actual trigger and RPC definitions have been reviewed.
