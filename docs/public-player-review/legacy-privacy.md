# Existing Leaderboard privacy finding

CSV 98 shows that `get_leaderboard` (Guess the Career), `get_flag_leaderboard` (Flag Quiz) and `ap_get_leaderboard` (Guess the Airport) include `user_id` in their public `entries` arrays. These entries also contain the opaque `profile_id`. On other inspected boards, an ID in the authenticated caller’s `me` object is a separate case.

PR #43 leaves those existing RPCs intact. The new card uses auth IDs only inside PostgreSQL for joins, ordering and caller scoping. Its response contains the opaque profile ID, published fields and the authenticated caller’s own game scores. The verification script reads old `me` responses locally within the database and reports aggregate comparisons without returning their contents.
