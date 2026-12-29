// Real browser checks against the generated static build. Never use live accounts
// or external requests. This server approximates clean URLs and explicit rewrites;
// the actual Vercel HTTP behavior is deliberately tested separately.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
import {SITE,generate,landingPairs} from '../build-seo.mjs';
import {sharePlan} from '../build-seo-share.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFile(resolve(root,p),'utf8');
const config=JSON.parse(await read('vercel.json'));
const pairs=landingPairs(await read('mobile-shell/catalog.js'));
const {paths}=generate();
const engine=process.argv[2]||'chromium';
const browserType={chromium,webkit}[engine];
assert.ok(browserType,'Specify chromium or webkit');
const out=resolve(root,'seo-test-results');
await mkdir(out,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.json':'application/json','.xml':'application/xml','.txt':'text/plain','.ico':'image/x-icon','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    const path=decodeURIComponent(url.pathname);
    if(path.includes('..')||path.includes('\\')){res.writeHead(400);return res.end();}
    const rule=(config.rewrites||[]).find(r=>r.source===path);
    const target=rule?rule.destination:path;
    const rel=target.replace(/^\/+/,'');
    const candidates=target==='/'?['index.html']:[rel,rel+'.html',rel.replace(/\/$/,'')+'/index.html'];
    let file;
    for(const candidate of candidates){
      const f=resolve(root,candidate);
      if(!f.startsWith(root.endsWith(sep)?root:root+sep))continue;
      try{if((await stat(f)).isFile()){file=f;break;}}catch{}
    }
    const status=file?200:404;
    file ||= resolve(root,'404.html');
    res.writeHead(status,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(await readFile(file));
  }catch(e){res.writeHead(500);res.end('Test server error');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await browserType.launch({headless:true});
const report={engine,canonical:0,secondary:0,flows:[],errors:[]};
let lastPage;
async function context(options){
  const c=await browser.newContext(options);
  await c.route('**/*',route=>{
    const url=route.request().url();
    return url.startsWith(origin+'/')?route.continue():route.abort();
  });
  return c;
}
async function go(page,path){
  lastPage=page;
  const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
  assert.equal(response?.status(),200,path);
}
async function wait(page,selector){
  await page.locator(selector).first().waitFor({state:'visible',timeout:10000});
}
async function count(page,selector,n){
  await page.waitForFunction(({selector,n})=>document.querySelectorAll(selector).length===n,{selector,n},{timeout:10000});
}
async function href(page,selector,value){
  assert.equal(await page.locator(selector).first().getAttribute('href'),value,selector);
}
async function screenshot(page,name){
  await page.screenshot({path:resolve(out,engine+'-'+name+'.png'),fullPage:true,timeout:10000});
}
try{
  const staticContext=await context({javaScriptEnabled:false,viewport:{width:390,height:844}});
  const page=await staticContext.newPage();
  const social=sharePlan();
  const homeMeta=social.find(p=>p.path==='/');
  const gameCount=social.filter(p=>p.path===p.primary&&p.path!=='/'&&p.path!=='/play/mumla-eng').length;
  for(const path of paths){
    await go(page,path);
    assert.equal(await page.locator('head script[src="/play/shared/analytics.js?v=2"]').count(),1,path);
    assert.equal(await page.locator('head link[rel="canonical"]').count(),1,path);
    await href(page,'head link[rel="canonical"]',SITE+path);
    assert.ok((await page.title()).trim(),path);
    if(path==='/'){
      assert.equal(await page.title(),homeMeta.title);
      assert.equal(await page.locator('#guest-home-title').textContent(),"Free games. Daily puzzles.");
      assert.ok((await page.locator('.guest-home-hero > p').textContent()).includes('Discover '+gameCount+' free games on Disco Games.'));
      assert.equal(await page.locator('meta[name="description"]').getAttribute('content'),homeMeta.description);
      assert.equal(await page.locator('meta[property="og:title"]').getAttribute('content'),homeMeta.title);
    }
    assert.ok((await page.locator('head meta[name="description"]').getAttribute('content')).trim(),path);
    const robots=await page.locator('head meta[name="robots"],head meta[name="googlebot"]').evaluateAll(nodes=>nodes.map(n=>n.content));
    assert.ok(!robots.some(v=>/\b(noindex|none)\b/i.test(v)),path);
    assert.ok(await page.locator('main h1').count()>=1,'Missing main heading '+path);
    assert.equal(await page.locator('head meta[property="og:url"]').getAttribute('content'),SITE+path);
    const image=await page.locator('head meta[property="og:image"]').getAttribute('content');
    assert.ok(image.startsWith(SITE+'/'),path);
    assert.equal((await stat(resolve(root,new URL(image).pathname.slice(1)))).isFile(),true,path);
    const json=JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    assert.ok(json['@graph'].some(n=>n.url===SITE+path&&n['@id']===SITE+path+'#webpage'),path);
    const lang=await page.locator('html').getAttribute('lang');
    assert.equal(lang,social.find(p=>p.path===path)?.lang||'en',path);
    report.canonical++;
  }
  for(const pair of pairs){
    await go(page,pair.play);
    assert.match(await page.locator('meta[name="robots"]').getAttribute('content'),/\bnoindex\b/);
    assert.equal(await page.locator('link[rel="canonical"]').count(),0);
    report.secondary++;
  }
  for(const path of ['/play/mumla','/play/mumla-eng']){
    await go(page,path);
    await href(page,'link[hreflang="sv"]',SITE+'/play/mumla');
    await href(page,'link[hreflang="en"]',SITE+'/play/mumla-eng');
  }
  await go(page,'/games');
  await wait(page,'.library-full-index summary');
  await page.locator('.library-full-index summary').click();
  assert.ok(await page.locator('.library-full-index a[href="/play/mumla-eng"]').isVisible());
  assert.equal(await page.locator('.library-full-index li').count(),paths.filter(p=>social.some(g=>g.path===p&&g.path===g.primary&&p!=='/'&&p!=='/play/mumla-eng')).length);
  await screenshot(page,'static-library');
  await staticContext.close();
  for(const [device,viewport] of [['mobile',{width:390,height:844}],['desktop',{width:1440,height:900}]]){
    const c=await context({viewport});
    const p=await c.newPage();
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    // Capture the original server-rendered element before deferred scripts run.
    await p.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const node = document.querySelector('[data-static-home]');
        if (node) { window.__initialGuest = node; observer.disconnect(); }
      });
      observer.observe(document,{subtree:true,childList:true});
    });
    await go(p,'/');
    await wait(p,'[data-home-kind="guest"]');
    assert.equal(await p.title(),homeMeta.title,'Hydration must preserve homepage SEO title');
    assert.equal(await p.locator('#guest-home-title').textContent(),"Free games. Daily puzzles.");
    await p.evaluate(()=>{location.hash='faq';});
    await p.waitForFunction(()=>document.title==='Disco Games · FAQ');
    await p.evaluate(()=>{location.hash='home';});
    await p.waitForFunction(t=>document.title===t,homeMeta.title);
    await wait(p,'[data-home-kind="guest"]');
    // Reload for the existing prerendered-node identity regression below.
    await go(p,'/');
    await wait(p,'[data-home-kind="guest"]');
    assert.equal(await p.locator('script[src="/_vercel/insights/script.js"]').count(),0,'No SDK on local test origin');
    assert.equal(await p.locator('.disco-analytics-choice').count(),0,'No tracking prompt on test origin');
    assert.ok(await p.evaluate(()=>window.__initialGuest===document.querySelector('.guest-home')), 'Guest hydration replaced static DOM');
    const weekly = p.locator('[data-library-weekly-cards] a');
    assert.equal(await weekly.count(),7,'Weekly game links preserved');
    assert.ok(await p.locator('.guest-home-button[href="/games"]').isVisible());
    const overflow = await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=2,'Home horizontal overflow '+device+': '+overflow);
    await screenshot(p,device+'-home');
    await href(p,'.guest-home-button[href="/games"]','/games');
    await p.locator('.guest-home-button[href="/games"]').click();
    await p.waitForURL(origin+'/games');
    await wait(p,'#library-search');
    await p.locator('#library-search').fill('NHL');
    await count(p,'[data-library-results] [data-library-game]',2);
    assert.ok(await p.locator('[data-library-game="hockey-play-offs"]').isVisible());
    await p.locator('#library-search').fill('zzzzzzzz');
    await wait(p,'.library-empty');
    await p.locator('[data-library-reset]').click();
    await wait(p,'[data-library-results] [data-library-game]');
    await p.locator('[data-library-sort]').selectOption('alphabetical');
    await count(p,'[data-library-results] [data-library-game]',social.filter(g=>g.path===g.primary&&g.path!=='/'&&g.path!=='/play/mumla-eng').length);
    await p.locator('[data-library-category="geography"]').click();
    await p.waitForURL(origin+'/games/geography');
    await wait(p,'.library-subcategories a[href="#games/geography/flags"]');
    await p.locator('.library-subcategories a[href="#games/geography/flags"]').click();
    await p.waitForURL(origin+'/games/geography#games/geography/flags');
    await count(p,'[data-library-results] [data-library-game]',2);
    assert.ok(await p.locator('[data-library-game="flag"]').isVisible());
    await p.locator('[data-library-category=""]').click();
    await p.waitForURL(origin+'/games');
    await go(p,'/#games/logic');
    await wait(p,'[data-library-category="logic"][aria-current="page"]');
    await go(p,'/about');
    await wait(p,'main h1');
    await p.locator('main a[href="/contact"]').click();
    await p.waitForURL(origin+'/contact');
    assert.ok(await p.locator('main a[href="mailto:info@disco.games"]').isVisible());
    await go(p,'/#faq');
    await wait(p,'h1');
    assert.match(await p.locator('h1').textContent(),/Frequently asked questions/);
    await go(p,'/games');
    await wait(p,'#library-search');
    const width=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(width<=2,'Page-level horizontal overflow '+device+': '+width);
    await screenshot(p,device+'-games');
    assert.deepEqual(errors,[],'Unhandled JS errors on '+device);
    report.flows.push(device);
    await c.close();
  }
  console.log(JSON.stringify(report,null,2));
}catch(e){
  report.errors.push(String(e.stack||e));
  if(lastPage&&!lastPage.isClosed())await screenshot(lastPage,'failure').catch(()=>{});
  throw e;
}finally{
  await writeFile(resolve(out,engine+'.json'),JSON.stringify(report,null,2)+'\n');
  await browser.close();
  await new Promise(r=>server.close(r));
}
