# Rankings

The shell uses the existing Supabase client and the same global queries
as the legacy homepage. Each request asks for up to ten rows. The
database supplies placements and the current user's rank.

| Game | RPC | Global scope |
| --- | --- | --- |
| Guess the Career | `get_leaderboard` | `p_league_id: null`, `p_club_id: null` |
| Guess the Airport | `ap_get_leaderboard` | `p_continent: null` |
| Flag Quiz | `get_flag_leaderboard` | `p_continent: null`, `p_subcategory: null` |

The podium appears only when the returned positive-score placements
include an unambiguous first, second and third place. The list preserves
the returned placement for ties and partial results. The personal rank
requires a registered session and a matching `me.user_id`. Country and
period filters are omitted pending backend support. Mumla and Ultimate
Season are deferred.

## Production activation

The legacy homepage calls all three RPCs for signed-out visitors, and the
public game code uses them for leaderboard views. The repository sources
do not establish the deployed database grants or prove that the function
bodies are read-only. This stage made no production RPC calls.

Before exercising these endpoints from 2.0 against production, verify the
deployed signatures, actual `anon` and `authenticated` EXECUTE grants,
row-level visibility, and the function bodies and dependencies. Confirm
they only read data, and check that public results expose only intended
fields and signed-in `me` is scoped to the current identity. Use the same
parameters in staging. The frontend uses the established JSON RPC contract
with null filters.

Default localhost and Vercel Preview create no production Supabase client.
With an approved non-production configuration as described in
[AUTH.md](AUTH.md), Rankings uses that same isolated client. Local browser
tests exercise the Supabase SDK with intercepted responses.
