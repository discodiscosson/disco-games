// Serve a synthetic document only. All resources and CSP reports are intercepted.
const assert = require('node:assert/strict');
const pw = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const rules = require('../../vercel.json').headers.find(r=>r.source==='/(.*)').headers;
const headers = Object.fromEntries(rules.map(({key,value})=>[key.toLowerCase(),value]));
assert.equal(headers['x-content-type-options'],'nosniff');
assert.equal(headers['referrer-policy'],'strict-origin-when-cross-origin');
assert.equal(headers['permissions-policy'],'camera=(), microphone=(), geolocation=()');
const origin = 'https://fixture.invalid';
const reportOnly = "default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; report-uri /local-report";
(async()=>{
  for (const engine of ['chromium','webkit']) {
    const browser = await pw[engine].launch();
    try {
      const page = await browser.newPage({serviceWorkers:'block'});
      await page.route('**/*',route=>{
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname !== '/') return route.abort();
        return route.fulfill({contentType:'text/html',headers:{...headers,
          'content-security-policy-report-only':reportOnly},body:'<script>window.ready=true</script>'});
      });
      const report = page.waitForRequest(origin+'/local-report',{timeout:4000});
      await page.goto(origin);
      assert.equal(await page.evaluate(()=>window.ready),true);
      assert.equal((await report).method(),'POST');
      if (engine==='chromium') assert.deepEqual(await page.evaluate(()=>
        ['camera','microphone','geolocation'].map(k=>document.featurePolicy.allowsFeature(k))),[false,false,false]);
      console.log(engine,'PASS');
    } finally { await browser.close(); }
  }
})().catch(err=>{console.error(err.name);process.exitCode=1;});
