"""Disposable GoTrue/PostgREST HTTP integration. Never targets a hosted URL."""
import base64
import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request

AUTH = "http://dd-auth:9999"
REST = "http://dd-rest:3000"
DEFAULT = ["tango", "zip", "minesweeper", "queens-star-battle", "hashi", "skyscrapers", "akari"]
ALT = DEFAULT[:-1] + ["sudoku-daily"]
OTHER = DEFAULT[:-1] + ["killer-sudoku-daily"]
SECRET = os.environ["DD_TEST_JWT_SECRET"]


def request(origin, path, method="GET", body=None, token=None, expected=(200,)):
    assert origin in (AUTH, REST)
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(origin + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as result:
            status, raw = result.status, result.read()
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read()
    if status not in expected:
        # Never emit a session token or credentials in logs.
        try:
            error_code = json.loads(raw).get("code") or json.loads(raw).get("error_code")
        except Exception:
            error_code = None
        raise AssertionError(f"{method} {path}: HTTP {status}, error code {error_code}; expected {expected}")
    return json.loads(raw) if raw else None


def wait_ready():
    for _ in range(90):
        try:
            request(AUTH, "/health")
            request(REST, "/", expected=(200, 401))
            return
        except (OSError, AssertionError):
            time.sleep(1)
    raise RuntimeError("Local Auth/REST containers not ready")


def rpc(name, token=None, body=None, expected=(200,)):
    return request(REST, "/rpc/" + name, "POST", body if body is not None else {}, token, expected)


def jwt_admin():
    def enc(raw):
        return base64.urlsafe_b64encode(raw).decode().rstrip("=")
    head = enc(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    data = enc(json.dumps({"role": "service_role", "aud": "authenticated",
                           "iss": AUTH, "exp": int(time.time()) + 600}).encode())
    msg = head + "." + data
    return msg + "." + enc(hmac.new(SECRET.encode(), msg.encode(), hashlib.sha256).digest())


def guest():
    session = request(AUTH, "/signup", "POST", {"data": {}}, expected=(200, 201))
    assert session["user"]["is_anonymous"] is True
    assert session["user"]["id"] and session["access_token"] and session["refresh_token"]
    return session


def assert_selection(token, games):
    result = rpc("disco_home_snapshot", token)
    assert result["daily_disco"]["games"] == games, "Wrong account selection"
    assert result["daily_disco"]["next"] == games, "Wrong next account selection"


wait_ready()
rpc("disco_daily_customize", body={"p_games": DEFAULT}, expected=(401, 403, 404))
print("PASS: unauthenticated customization rejected", flush=True)

a = guest()
b = guest()
aid, bid = a["user"]["id"], b["user"]["id"]
at, bt = a["access_token"], b["access_token"]
assert aid != bid
assert_selection(at, DEFAULT)
assert_selection(bt, DEFAULT)
assert rpc("disco_daily_customize", at, {"p_games": ALT})["games"] == ALT
assert rpc("disco_daily_customize", bt, {"p_games": OTHER})["games"] == OTHER
assert_selection(at, ALT)
assert_selection(bt, OTHER)
rpc("disco_daily_customize", at, {"p_games": DEFAULT[:-1] + ["unknown-game"]}, expected=(400,))
rpc("disco_daily_customize", at, {"p_games": DEFAULT[:-1] + [DEFAULT[0]]}, expected=(400,))
assert_selection(at, ALT)
print("PASS: real anonymous JWTs, separate accounts, valid/invalid preferences", flush=True)

# Email identity conversion is real GoTrue but intentionally NOT Google OAuth.
# The local test service auto-confirms email, sends no mail, and has no external network.
email = "daily-disco-test@example.com"
password = "DD-fixture-only-Password-27"
linked = request(AUTH, "/user", "PUT", {"email": email}, at)
assert linked["id"] == aid
session = request(AUTH, "/token?grant_type=refresh_token", "POST",
                  {"refresh_token": a["refresh_token"]})
assert session["user"]["id"] == aid and not session["user"]["is_anonymous"]
at = session["access_token"]
request(AUTH, "/user", "PUT", {"password": password}, at)
assert_selection(at, ALT)
signed_in = request(AUTH, "/token?grant_type=password", "POST", {"email": email, "password": password})
assert signed_in["user"]["id"] == aid and signed_in["user"]["is_anonymous"] is False
assert_selection(signed_in["access_token"], ALT)
assert_selection(bt, OTHER)
print("PASS: real guest-to-email identity conversion, token refresh, password login and preserved preferences", flush=True)

request(AUTH, "/logout?scope=local", "POST", {}, signed_in["access_token"], expected=(200, 204))
request(AUTH, "/token?grant_type=refresh_token", "POST",
        {"refresh_token": signed_in["refresh_token"]}, expected=(400, 401, 403))
print("PASS: sign-out revokes session refresh; no claim of immediate access-token revocation", flush=True)

# Delete only the two disposable users via real Auth's admin endpoint. The SQL test
# that follows checks FK cascades; this is not the production delete_my_account RPC.
admin = jwt_admin()
for uid in (aid, bid):
    request(AUTH, "/admin/users/" + uid, "DELETE", token=admin, expected=(200, 204))
print("PASS: two synthetic Auth identities deleted via admin API", flush=True)
