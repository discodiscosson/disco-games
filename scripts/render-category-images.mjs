import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {categoryPlan} from './build-seo-categories.mjs';
import {svgFor} from './build-seo-share.mjs';

const root = new URL('../',import.meta.url);
const require = createRequire(new URL('./seo-renderer/package.json',import.meta.url));
const sharp = require('sharp');
const sprite = readFileSync(new URL('mobile-shell/stickers.svg',root),'utf8');
const symbols = new Map([...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)">([\s\S]*?)<\/symbol>/g)].map(m=>[m[1],[m[1],m[2],m[3]]]));
const logo = await sharp(readFileSync(new URL('mobile-shell/logo-v2.webp',root))).resize({width:300,height:78,fit:'inside'}).png().toBuffer();
mkdirSync(new URL('share/',root),{recursive:true});
for (const page of categoryPlan()) {
  const png = await sharp(svgFor({...page,title:page.name+' – Free online games | Disco Games'},symbols.get(page.art))).composite([{input:logo,left:62,top:36}]).png().toBuffer();
  writeFileSync(new URL(page.image,root),png);
}
console.log('Rendered category share images.');
