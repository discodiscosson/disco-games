// Run from a clean repository root. No live services, credentials or application builds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
const lock = require('../../scripts/seo-renderer/package-lock.json');
for (const [name, pkg] of Object.entries(lock.packages)) {
  if (!name) continue;
  assert.equal(new URL(pkg.resolved).origin, 'https://registry.npmjs.org');
  assert.match(pkg.integrity,/^sha512-/);
}
const config = require('../../vercel.json');
const rules = config.headers.find(r=>r.source==='/(.*)').headers;
assert.ok(rules.some(h=>h.key==='X-Content-Type-Options' && h.value==='nosniff'));
const files = fs.readdirSync('scripts').filter(f=>/^check-[a-z-]+-state\.[cm]js$/.test(f));
assert.ok(files.length>=14);
for (const file of [...files,'check-profile-style.cjs']) {
  const result = spawnSync(process.execPath,['scripts/'+file],{timeout:30000,stdio:'ignore',env:{TZ:'UTC'}});
  assert.equal(result.status,0,file);
}
console.log(files.length, 'state suites and profile style passed');
