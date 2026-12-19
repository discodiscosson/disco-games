# Public Player Card SQL candidate

1. Review the installed functions with `00_preflight.sql`. Check the eight global rank implementations against the published contracts before installation.
2. After approval, run `01_public_player_card.sql` as the migration owner. The transaction stops if the installed Overall or public profile function differs from the reviewed definition.
3. Run `02_verify.sql`. A populated sample should report matching Overall scores and ranks, 26 games, and public fields only.
4. `90_rollback.sql` removes the candidate RPC. The existing profile and Leaderboard RPCs and the scoring tables are preserved.

The eight exact game rankings are Capitals, Countries, Football Stadiums, Football/Hockey/Basketball Play-offs, What? and Va?. The remaining 18 need verified eligibility and sort definitions. The frontend shows unavailable ranks until support is added.

`test_local.sql` is for an isolated PostgreSQL 17 database initialized with the existing profile-history `test_fixture.sql`, its `03_vocabulary_leaderboards.sql` and this candidate. It inserts synthetic rows inside a transaction and rolls them back.
