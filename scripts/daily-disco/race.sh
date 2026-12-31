#!/bin/bash
# Only run in the disposable fixture after check.sql, with a unique database.
set -eu
[[ "$PGDATABASE" == ddtest_* && "$PGHOST" == /* ]] || exit 1
fixture() {
  psql -X -qAt -v ON_ERROR_STOP=1 -c "set test.uid='00000000-0000-0000-0000-000000000003'; $1"
}
fixture "insert into auth.users(id) values(auth.uid());
 update daily_disco_private.release set enabled=true,first_day=akari_private.day_of(now());"
pids=()
for game in tango zip minesweeper queens hashi skyscrapers akari akari zip; do
  offset=0
  if [[ "$game" == queens ]]; then offset=1; fi
  fixture "insert into ${game}_private.plays values(auth.uid(),akari_private.day_of(now())-$offset,false,now(),null)" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ $(fixture "select score from daily_disco_private.scores where user_id=auth.uid()") == 1 ]]
[[ $(fixture "select cardinality(normal) from daily_disco_private.rounds where user_id=auth.uid()") == 7 ]]
echo "Concurrent completions PASS"
