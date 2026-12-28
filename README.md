# disco.games

Statisk HTML, CSS och JavaScript. Vercel kör byggskripten i vercel.json.

- `mobile-shell/catalog.js` – den publika spelkatalogen.
- `index.html` – startsidan.
- `robots.txt` och `sitemap.xml` – sökmotorer.
- `scripts/build-seo.mjs` – genererar sitemap från spelkatalogen och validerar varje avsedd SEO-sida.
- `seo/games.json` – källan för unika SEO-titlar och metabeskrivningar på alla kanoniska sidor.
- `scripts/build-seo-metadata.mjs` – applicerar metadata på HTML vid build och synkroniserar befintliga Open Graph- och Twitter-titlar/beskrivningar.
- `scripts/check-seo.mjs` – regressionstester och kontroll av genererad sitemap.

## SEO vid speluppdateringar
Behåll spelets befintliga URL och självpekande canonical. Redigera SEO-titel och metabeskrivning i `seo/games.json`; byggskriptet applicerar dem utan att ändra spelets gränssnitt.
Sitemap genereras automatiskt vid varje Vercel-build; redigera den inte för hand.
Vid nya spel: lägg till spelet i katalogen, skapa en indexerbar sida med korrekt canonical, titel och metabeskrivning och lägg till dess SEO-post i `seo/games.json`.
Elva äldre spel behåller sina etablerade informationssidor som SEO-adresser, och Mumla har två språkversioner.
Ändra en SEO-override endast som del av en medveten URL-migration.
Kör `node scripts/build-seo.mjs && node scripts/build-seo-metadata.mjs && node scripts/build-seo-share.mjs && node scripts/check-seo.mjs` lokalt och committa den genererade sitemap.xml.
Bygget stoppar vid saknad sida, fel canonical, noindex, saknad titel/beskrivning, duplicerad sitemap-adress eller duplicerad titel/beskrivning mellan kanoniska sidor.
Kontrollen gäller statiska HTML-filer och exakta ovillkorliga redirect-regler, inte live HTTP-status, dynamiska redirects eller externa domäner.

## Indexeringsstrategi för informationssidor och spelsidor

- För spel med en etablerad informationssida är den sidan primär för sök: indexerbar, självpekande canonical, med direkt länk till spelet. Endast informationssidan finns i sitemap.
- Tillhörande /play-adress är fortsatt spelbar och länkbar men har `noindex,follow` utan canonical. Sidorna har olika funktioner; ingen omdirigering mellan dem.
- Övriga spel indexeras direkt på sin /play-adress. Mumlas två språkversioner är separata kanoniska sidor.
- Spelkatalogen ska fortsatt länka direkt till spelen, inte tvinga spelaren genom informationssidan.
- `landing` i build-seo.mjs är den gemensamma källan för SEO-undantagen. Byggtestet verifierar båda sidorna, spellänken och sitemap för varje par.
- Ingen automatisk migrering av etablerade adresser. Inför en framtida migrering: kontrollera Search Console per URL, bevara användbar spelinformation, gör spelsidan indexerbar, uppdatera canonical, internlänkar och sitemap och använd permanent redirect från den gamla informationssidan. Följ upp trafik och indexering efter publicering.

## Delningsbilder
Kör `npm install` innan lokala SEO-byggen. `scripts/build-seo-share.mjs` genererar PNG-bilder i 1200 × 630 från spelens befintliga stickers, kategorifärger och V2-logotyp. Startsidan och de tre playoff-bilderna återanvänds. Informations- och spelsidor delar spelbild men får sin egen og:url. Social metadata genereras vid build och testas på alla publika speladresser. Sharp används enbart i byggsteget. Inga bildtjänster behövs.
