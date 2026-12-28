# disco.games

Statisk HTML, CSS och JavaScript. Vercel kör byggskripten i vercel.json.

- `mobile-shell/catalog.js` – den publika spelkatalogen.
- `index.html` – startsidan.
- `robots.txt` och `sitemap.xml` – sökmotorer.
- `scripts/build-seo.mjs` – genererar sitemap från spelkatalogen och validerar varje avsedd SEO-sida.
- `scripts/check-seo.mjs` – regressionstester och kontroll av genererad sitemap.

## SEO vid speluppdateringar
Behåll spelets befintliga URL, självpekande canonical, unika titel och metabeskrivning.
Sitemap genereras automatiskt vid varje Vercel-build; redigera den inte för hand.
Vid nya spel: lägg till spelet i katalogen och skapa en indexerbar sida med korrekt metadata.
Elva äldre spel behåller sina etablerade informationssidor som SEO-adresser, och Mumla har två språkversioner.
Ändra en SEO-override endast som del av en medveten URL-migration.
Kör `node scripts/build-seo.mjs && node scripts/check-seo.mjs` lokalt och committa den genererade sitemap.xml.
Bygget stoppar vid saknad sida, fel canonical, noindex, saknad titel/beskrivning eller duplicerad sitemap-adress.
Kontrollen gäller statiska HTML-filer och exakta ovillkorliga redirect-regler, inte live HTTP-status, dynamiska redirects eller externa domäner.
