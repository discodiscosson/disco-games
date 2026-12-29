// Exercise every shape with synthetic progress. Never contact production.
const { strict: assert } = require('node:assert');
const path = require('node:path');
const pw = require(process.env.DISCO_PLAYWRIGHT_MODULE || 'playwright');
const shapes = require('../play/us-states/atlas.json');

async function test(engine) {
  const browser = await pw[engine].launch(engine==='chromium' && process.env.DISCO_BROWSER_PATH
    ? { executablePath:process.env.DISCO_BROWSER_PATH } : {});
  try {
    const page = await browser.newPage({ viewport:{width:320,height:568}, isMobile:true, hasTouch:true });
    await page.route('**/*', route => {
      const file = new URL(route.request().url()).pathname;
      if (file==='/') return route.fulfill({ contentType:'text/html', body:
        '<link rel="stylesheet" href="/atlas.css"><link rel="stylesheet" href="/country.css">' +
        '<div style="width:290px;height:180px" id="map"></div><div class="map-tools"><span id="solved"></span>' +
        '<span id="remaining"></span><button id="zoom"></button></div><div id="keyboard" tabindex="-1"></div>' });
      if (!['/map.js','/atlas.json','/atlas.css','/country.css'].includes(file)) return route.abort();
      return route.fulfill({path:path.join(__dirname,'../play',file==='/country.css'?'countries/atlas.css':'us-states'+file)});
    });
    await page.goto('https://example.test/');
    const checked = await page.evaluate(async tiles => {
      const {loadMap,drawMap} = await import('/map.js');
      await loadMap();
      const host = document.querySelector('#map');
      const tested = [];
      for (const tile of tiles) {
        const found = Object.fromEntries(tiles.filter(t=>t!==tile).map(t=>[t,'MW']));
        const card = { tile, found, total:50, completed:49 };
        drawMap(host,card);
        const area = host.getBoundingClientRect();
        const target = host.querySelector('.target');
        const rect = target.getBoundingClientRect();
        if (rect.left<area.left-1 || rect.top<area.top-1 || rect.right>area.right+1 || rect.bottom>area.bottom+1 ||
            rect.width<10 || rect.height<10 || getComputedStyle(target).fill!=='rgb(255, 101, 174)' ||
            host.querySelectorAll('.solved').length!==49) throw Error('Target missing or clipped '+tile);
        const boxes = Array.from(host.querySelectorAll('text'), t=>t.getBoundingClientRect());
        boxes.forEach((b,i)=>{
          if (boxes.slice(i+1).some(c=>b.left<c.right && c.left<b.right && b.top<c.bottom && c.top<b.bottom)) throw Error('Overlapping labels');
        });
        drawMap(host,card,{status:'correct',code:'XY'});
        if (getComputedStyle(host.querySelector('.target')).fill!=='rgb(218, 250, 85)') throw Error('Missing solved colour');
        tested.push(tile);
      }
      return tested.length;
    },Object.keys(shapes));
    assert.equal(checked,50);
    console.log(engine,checked,'state views passed');
  } finally { await browser.close(); }
}

(async()=>{for(const engine of ['chromium','webkit']) await test(engine);})().catch(err=>{console.error(err);process.exitCode=1;});
