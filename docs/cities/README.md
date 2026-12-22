# Cities release candidate

1,000 non-capital cities from the reviewed private GeoNames catalogue. Guess the country, with rounded population as a clue. One point for each distinct city first solved; skipped and incorrect cities return in later shuffled cycles. The private answer catalogue is not checked into Git.

The frontend uses the shared quiz keyboard, ticket, result card, settings, session and guest verification. This PR must stay in draft until the private Supabase install and integration are verified: game RPCs, profile/point event adapters, daily/monthly/all-time leaderboard and Overall, home/public player snapshots, account erasure, and permission/replay tests. The generic leaderboard route expects the database to support game key cities. No client-authoritative points or fallback public answers.

Data attribution: GeoNames (https://www.geonames.org/), CC BY 4.0. Population figures are rounded estimates and administrative boundaries vary.
