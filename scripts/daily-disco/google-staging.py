"""Loopback-only test gateway. Never serves the real site or connects to its API."""
import base64
import hashlib
import hmac
import http.client
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AUTH_PORT, REST_PORT = map(int, sys.argv[1:3])
SECRET = pathlib.Path(sys.argv[3]).read_text()
ROOT = pathlib.Path(__file__).resolve().parents[2]
ORIGIN = "http://127.0.0.1:54321"
SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js"
SDK_SRI = "52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV"
RUN_ID = hashlib.sha256(SECRET.encode()).hexdigest()[:16]


def enc(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


head = enc(b'{"alg":"HS256","typ":"JWT"}')
payload = enc(json.dumps({"role": "anon", "iss": "local-google-test",
                          "exp": int(time.time()) + 7200}).encode())
message = head + "." + payload
anon = message + "." + enc(hmac.new(SECRET.encode(), message.encode(), hashlib.sha256).digest())
# Only the public anon test token goes to the browser. The signing key and Google
# client secret never leave the server or appear in an HTTP response.
del SECRET, message, head, payload

with urllib.request.urlopen(SDK_URL, timeout=30) as response:
    sdk = response.read(4_000_000)
if base64.b64encode(hashlib.sha384(sdk).digest()).decode() != SDK_SRI:
    raise SystemExit("SDK integrity mismatch; stopped before serving OAuth")
# Load the actual candidate auth.js, with exactly four local-only environment
# substitutions. Do not edit the production file or expose it on a preview host.
source = (ROOT / "mobile-shell/auth.js").read_text()
production = "https://hnsldcynysirhrwahaif.supabase.co"
if source.count(production) != 2:
    raise SystemExit("Unexpected production auth origin declarations")
source = source.replace(production, ORIGIN)
source, count = re.subn(r"const SUPABASE_ANON_KEY = '[^']+';", lambda _: "const SUPABASE_ANON_KEY = " + json.dumps(anon) + ";", source)
assert count == 1
old = "location.protocol === 'https:' && location.hostname === 'www.disco.games'"
assert source.count(old) == 1
source = source.replace(old, "location.origin === " + json.dumps(ORIGIN))
assert source.count("; SameSite=Lax; Secure; Domain=.disco.games") == 1
source = source.replace("; SameSite=Lax; Secure; Domain=.disco.games", "; SameSite=Lax")
# New cookie name for each run; local HTTP host-only cookies are intentional.
source = source.replace("'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token'", json.dumps("dd-google-" + RUN_ID + "-auth-token"))
assert production not in source
assert "www.disco.games" not in source
home = (ROOT / "mobile-shell/home.js").read_text()
allowed = re.search(r"^const dualDailyGames = \[[^\n]+\];$", home, re.M)
validator = re.search(r"^function validDailySelection\(ids\) \{[\s\S]+?^\}", home, re.M)
assert allowed and validator
env = "\n".join([allowed.group(), validator.group(),
    "const publicRankingsPreviewHost='disabled.invalid'; const games=[];",
    "const discoRunId=" + json.dumps(RUN_ID) + ";",
    "function render() { if (typeof redrawTest==='function') queueMicrotask(redrawTest); }",
    "function updateLibraryAccount() { render(); }",
    "function normalizeProfileStyle() { return null; }"])
HTML = """<!doctype html><html lang="sv"><meta charset="utf-8">
<title>Daily Disco – lokalt Google-test</title>
<link rel="stylesheet" href="/test.css">
<script src="/sdk.js" defer></script><script src="/fixture-env.js" defer></script>
<script src="/auth-fixture.js" defer></script><script src="/checks.js" defer></script>
<main><h1>Daily Disco: Google OAuth</h1>
<p>Separat lokal testdatabas. Använd ett Google-testkonto. Ingen produktionsdata används.</p>
<p id="progress">Startar lokal autentisering…</p>
<button id="next" disabled>Starta</button><pre id="result" aria-live="polite"></pre>
<p>Inloggning öppnar den riktiga Google-sidan. Välj samma testkonto vid varje återkomst.</p>
</main></html>"""
CSS = """body{font:16px/1.5 system-ui,sans-serif;background:#f5f5f0;color:#171717;margin:0}main{max-width:640px;margin:6vh auto;padding:24px}button{border:0;border-radius:12px;padding:14px 20px;font:inherit;background:#d4fc53;color:#171717;font-weight:600;cursor:pointer}button:disabled{opacity:.5;cursor:default}pre{white-space:pre-wrap;background:white;padding:16px;border-radius:12px;min-height:80px}"""
STATIC = {
    "/": ("text/html; charset=utf-8", HTML.encode()),
    "/test.css": ("text/css; charset=utf-8", CSS.encode()),
    "/sdk.js": ("application/javascript", sdk),
    "/fixture-env.js": ("application/javascript", env.encode()),
    "/auth-fixture.js": ("application/javascript", source.encode()),
    "/checks.js": ("application/javascript", pathlib.Path(__file__).with_name("google-staging-checks.js").read_bytes()),
}


class Gateway(BaseHTTPRequestHandler):
    def log_message(self, *_):
        # Never log callback URLs, authorization codes, tokens or test identities.
        pass

    def send_body(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def handle_request(self):
        if self.headers.get("Host") != "127.0.0.1:54321":
            return self.send_body(403, "text/plain", b"Local host required")
        path = urllib.parse.urlsplit(self.path).path
        if self.command == "GET" and path in STATIC:
            content_type, body = STATIC[path]
            return self.send_body(200, content_type, body)
        if path.startswith("/auth/v1/"):
            upstream_port, target = AUTH_PORT, self.path[len("/auth/v1"):]
        elif path.startswith("/rest/v1/"):
            upstream_port, target = REST_PORT, self.path[len("/rest/v1"):]
        else:
            return self.send_body(404, "text/plain", b"Not found")
        if self.headers.get("Origin", ORIGIN) != ORIGIN:
            return self.send_body(403, "text/plain", b"Local origin required")
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none") and path != "/auth/v1/callback":
            return self.send_body(403, "text/plain", b"Cross-site request rejected")
        if path != "/auth/v1/callback" and self.command != "GET" and self.headers.get("Origin") != ORIGIN:
            return self.send_body(403, "text/plain", b"Local write origin required")
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 <= size <= 1_000_000:
                raise ValueError()
        except ValueError:
            return self.send_body(400, "text/plain", b"Invalid body size")
        body = self.rfile.read(size) if size else None
        headers = {}
        for k in ("Authorization", "apikey", "Content-Type", "Accept", "Prefer", "Range",
                  "Range-Unit", "X-Client-Info", "X-Supabase-Api-Version", "Origin"):
            if k in self.headers:
                headers[k] = self.headers[k]
        headers["X-Forwarded-Host"] = "127.0.0.1:54321"
        headers["X-Forwarded-Proto"] = "http"
        conn = http.client.HTTPConnection("127.0.0.1", upstream_port, timeout=30)
        try:
            conn.request(self.command, target, body=body, headers=headers)
            response = conn.getresponse()
            data = response.read(8_000_000)
            location = response.getheader("Location")
            if location:
                u = urllib.parse.urlsplit(location)
                if u.netloc and (u.scheme, u.netloc) not in (
                    ("http", "127.0.0.1:54321"), ("https", "accounts.google.com")
                ):
                    return self.send_body(502, "text/plain", b"Unexpected OAuth redirect")
            self.send_response(response.status)
            for key, value in response.getheaders():
                if key.lower() in ("content-type", "content-range", "range-unit", "location",
                                   "www-authenticate", "x-supabase-api-version", "set-cookie"):
                    self.send_header(key, value)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(data)
        except (OSError, http.client.HTTPException):
            self.send_body(502, "text/plain", b"Local upstream unavailable")
        finally:
            conn.close()

    do_GET = handle_request
    do_POST = handle_request
    do_PUT = handle_request
    do_PATCH = handle_request
    do_DELETE = handle_request


# Explicitly match the preflight on older macOS/Python versions.
class LoopbackServer(ThreadingHTTPServer):
    allow_reuse_address = True
    allow_reuse_port = False


try:
    server = LoopbackServer(("127.0.0.1", 54321), Gateway)
except OSError:
    raise SystemExit("Local port 54321 could not be bound. Stop the previous test server; check lsof -nP -iTCP:54321 -sTCP:LISTEN.") from None
with server:
    print("READY: http://127.0.0.1:54321/ (open in a private browser window)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
