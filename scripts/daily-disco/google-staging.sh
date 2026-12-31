#!/usr/bin/env bash
# Separate, disposable Google OAuth browser rehearsal. No production backups,
# Supabase credentials, production hosts or real player rows are used.
# Requires a NEW Google OAuth Web client JSON with only the local callback.
set -euo pipefail
umask 077
for cmd in docker python3 openssl; do command -v "$cmd" >/dev/null; done
if [[ $# != 1 || ! -f "$1" ]]; then
  echo 'Usage: bash google-staging.sh /path/to/NEW-local-google-client.json' >&2
  exit 2
fi
# Match the HTTP server's address reuse when restarting after a prior run.
# Recently closed connections may be in TIME_WAIT, which is not an active listener.
# Never terminate another process or choose an unregistered OAuth callback port.
python3 - <<'PY'
import socket
with socket.socket() as sock:
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("127.0.0.1", 54321))
        sock.listen(1)
    except OSError as err:
        raise SystemExit("Local port 54321 is unavailable. Stop the previous test server in its Terminal with Ctrl-C. Diagnostic: lsof -nP -iTCP:54321 -sTCP:LISTEN") from None
PY
client_json="$(python3 -c 'import pathlib,sys; print(pathlib.Path(sys.argv[1]).resolve())' "$1")"
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
name="dd-google-$(date +%s)-$$"
cleanup() {
  docker rm -fv "$name-rest" "$name-auth" "$name-db" >/dev/null 2>&1 || true
  docker network rm "$name-net" "$name-egress" >/dev/null 2>&1 || true
  rm -f "$tmp/auth.env" "$tmp/jwt-secret"
  rmdir "$tmp" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
secret="$(openssl rand -hex 32)"
printf '%s' "$secret" > "$tmp/jwt-secret"
# Reject production clients and unknown redirect destinations. Never print secrets.
python3 - "$client_json" "$tmp/auth.env" "$tmp/jwt-secret" <<'PY'
import json, pathlib, sys
client = json.loads(pathlib.Path(sys.argv[1]).read_text()).get("web", {})
callback = "http://127.0.0.1:54321/auth/v1/callback"
if client.get("redirect_uris") != [callback]:
    raise SystemExit("Use a NEW local-only Web application OAuth client with exactly " + callback)
cid, sec = client.get("client_id", ""), client.get("client_secret", "")
if not cid.endswith(".apps.googleusercontent.com") or not sec or any(c in cid+sec for c in "\r\n"):
    raise SystemExit("Invalid Google OAuth client JSON")
origins = client.get("javascript_origins", [])
if any(x != "http://127.0.0.1:54321" for x in origins):
    raise SystemExit("Only the local JavaScript origin is permitted")
jwt = pathlib.Path(sys.argv[3]).read_text()
pathlib.Path(sys.argv[2]).write_text(
    "GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID="+cid+"\n"+
    "GOTRUE_EXTERNAL_GOOGLE_SECRET="+sec+"\n"+
    "GOTRUE_JWT_SECRET="+jwt+"\n")
PY

# DB stays exclusively on the internal network, with no published port.
# Auth needs Google egress; REST also needs a non-internal network for Docker
# host port publishing. Both services publish exclusively on 127.0.0.1.
docker network create --internal "$name-net" >/dev/null
docker network create "$name-egress" >/dev/null
docker run -d --name "$name-db" --network "$name-net" --network-alias dd-auth-db \
  -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=ddtest_auth postgres:17.6 >/dev/null
for i in $(seq 1 60); do
  if docker exec "$name-db" pg_isready -h 127.0.0.1 -U postgres -d ddtest_auth >/dev/null 2>&1; then break; fi
  sleep 1
done
pg() { docker exec -i "$name-db" psql -X -U postgres -d ddtest_auth -v ON_ERROR_STOP=1 "$@"; }
pg <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE supabase_auth_admin NOLOGIN;
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'fixture-only';
GRANT anon, authenticated, service_role TO authenticator;
CREATE SCHEMA auth;
CREATE SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA public,auth,extensions TO anon,authenticated,service_role;
ALTER ROLE postgres SET search_path=auth,public,extensions;
SQL
docker run -d --name "$name-auth" --network "$name-net" --network "name=$name-egress,gw-priority=1" \
  --publish 127.0.0.1::9999 --env-file "$tmp/auth.env" \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 \
  -e API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 \
  -e GOTRUE_SITE_URL=http://127.0.0.1:54321 \
  -e GOTRUE_URI_ALLOW_LIST=http://127.0.0.1:54321 \
  -e GOTRUE_DB_DRIVER=postgres \
  -e 'GOTRUE_DB_DATABASE_URL=postgres://postgres:fixture-only@dd-auth-db:5432/ddtest_auth?sslmode=disable&search_path=auth%2Cpublic%2Cextensions' \
  -e DB_NAMESPACE=auth -e GOTRUE_DB_NAMESPACE=auth \
  -e GOTRUE_JWT_ISSUER=http://127.0.0.1:54321/auth/v1 \
  -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_EXP=3600 \
  -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
  -e GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=true \
  -e GOTRUE_MAILER_AUTOCONFIRM=true \
  -e GOTRUE_SECURITY_MANUAL_LINKING_ENABLED=true \
  -e GOTRUE_EXTERNAL_GOOGLE_ENABLED=true \
  -e GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=http://127.0.0.1:54321/auth/v1/callback \
  supabase/gotrue:v2.200.0 >/dev/null
rm -f "$tmp/auth.env"
for i in $(seq 1 90); do
  if docker exec "$name-auth" wget -q -O /dev/null http://127.0.0.1:9999/health >/dev/null 2>&1; then break; fi
  if [[ "$(docker inspect -f '{{.State.Running}}' "$name-auth")" != true ]]; then
    echo 'Local Auth startup failed (credentials/logs not displayed).' >&2; exit 1
  fi
  sleep 1
done
docker exec "$name-auth" wget -q -O /dev/null http://127.0.0.1:9999/health
pg <<'SQL'
DO $bootstrap$ BEGIN
 IF to_regprocedure('auth.uid()') IS NULL THEN
  EXECUTE $definition$ CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $body$
  SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
   nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
  $body$ $definition$;
 END IF;
END $bootstrap$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
CREATE TABLE public.profiles(user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
 username text,country_code text);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.profiles TO authenticated;
CREATE POLICY own_profile ON public.profiles FOR SELECT TO authenticated USING(user_id=auth.uid());
SQL
pg -v dd_real_auth=1 < ci-fixture.sql
pg < install.sql
pg < schedule.sql
pg <<'SQL'
UPDATE daily_disco_private.release SET first_day=akari_private.day_of(statement_timestamp());
REVOKE EXECUTE ON FUNCTION public.disco_home_snapshot() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.disco_home_snapshot() TO authenticated;
SQL
docker run -d --name "$name-rest" --network "$name-net" --network "name=$name-egress,gw-priority=1" \
  --publish 127.0.0.1::3000 \
  -e 'PGRST_DB_URI=postgres://authenticator:fixture-only@dd-auth-db:5432/ddtest_auth?sslmode=disable' \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$secret" \
  postgrest/postgrest:v14.18 >/dev/null

auth_port="$(docker port "$name-auth" 9999/tcp | sed -n 's/^127\.0\.0\.1://p')"
rest_port="$(docker port "$name-rest" 3000/tcp | sed -n 's/^127\.0\.0\.1://p')"
[[ "$auth_port" =~ ^[0-9]+$ && "$rest_port" =~ ^[0-9]+$ ]] || { echo 'Missing loopback port mapping' >&2; exit 1; }
python3 - "$auth_port" "$rest_port" <<'PY'
import http.client, sys, time
for name, port, path, statuses in (
    ("Auth", int(sys.argv[1]), "/health", (200,)),
    ("REST", int(sys.argv[2]), "/", (200, 401, 403)),
):
    for _ in range(60):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            conn.request("GET", path)
            response = conn.getresponse()
            if response.status in statuses:
                print("PASS: local " + name + " HTTP ready", flush=True)
                break
        except (OSError, http.client.HTTPException):
            pass
        finally:
            conn.close()
        time.sleep(1)
    else:
        raise SystemExit("Local " + name + " did not become ready")
PY
echo 'Local-only OAuth rehearsal: http://127.0.0.1:54321/'
echo 'Use a Google TEST account. Never share OAuth codes, URLs, credentials or logs.'
echo 'Close with Ctrl-C when finished; all test containers and accounts are disposable.'
python3 google-staging.py "$auth_port" "$rest_port" "$tmp/jwt-secret"
