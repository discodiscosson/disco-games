# Car Plates release review

Car Plates has 146 countries, with one point for each country first identified. Players enter country names using the shared keyboard and suggestion list. A blank Enter skips. The existing shared deck and saved progress flow resume play between sessions.

The static release contains exactly 146 reviewed SVGs under opaque filenames and the separate Car Plates reference credits. Country-to-image mappings, accepted aliases, SQL, and source review records stay in the private package. The 24 open review records are excluded from the game's catalogue, suggestions, stats and static files. They remain available for private reference.

## Release sequence

Verify a fresh encrypted backup and run the private read-only preflight. Run the numbered private migrations, including the 146-row import, and verify catalogue count, permissions and rankings before approving merge. The draft branch has automatic deployments disabled. The private runbook covers post-launch validation and rollback.
