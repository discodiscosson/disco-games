// Resolve the catalogue-dependent homepage metadata once for every SEO generator.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
export function resolveMetadata(config, catalogue=read('mobile-shell/catalog.js')) {
  const games=runInNewContext(catalogue+'\n;games;',Object.create(null),{timeout:1000});
  if(!Array.isArray(games)||!games.length)throw Error('Missing game catalogue');
  const home=config['/'];
  if(!home||typeof home.description!=='string'||home.description.split('{gameCount}').length!==2)throw Error('Homepage description must contain exactly one gameCount placeholder');
  return {...config,'/':{...home,description:home.description.replace('{gameCount}',String(games.length))}};
}
export function readMetadata(catalogue){return resolveMetadata(JSON.parse(read('seo/games.json')),catalogue);}
