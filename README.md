# disco.games

Statisk HTML, CSS och JavaScript. Vercel kör `node scripts/build.mjs`, som kör alla byggsteg i rätt ordning. Samma kommando används av GitHub Actions.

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
Kör `node scripts/build.mjs` lokalt och committa den genererade sitemap.xml.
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
Bilderna i `share/` är färdiga PNG-filer (1200 × 630). De genereras från befintliga spelstickers, kategorifärger och V2-logotyp. Startsidan och de tre playoff-bilderna återanvänds. Informations- och spelsidor delar spelbild men får egen og:url. Social metadata och bildkontroller körs vid varje Vercel-build utan externa paket.
Vid ändrad titel/sticker eller nytt spel: kör `npm ci --prefix scripts/seo-renderer` (eller `npm install --prefix scripts/seo-renderer` om lockfil saknas), sedan `node scripts/build-seo-share.mjs --render-images`. Committa ändrade PNG-filer. Sharp är endast ett lokalt bildverktyg, inte ett beroende i produktionsbygget.

## Strukturerad data (JSON-LD)
`scripts/build-seo-structured-data.mjs` använder samma spel- och URL-plan som metadata och delningsbilder. En JSON-LD-graf per kanonisk sida beskriver Disco Games (Organization, WebSite), själva sidan (WebPage) och spelet (VideoGame + WebApplication). De tre befintliga synliga brödsmulorna bevaras. För informationssidor pekar spelets URL direkt på spelsidan och mainEntityOfPage på informationssidan. Mumla har separata språkobjekt. Inga påhittade betyg, recensioner eller spelarantal; inga extra FAQ- eller andra rich-result-typer utan motsvarande synligt innehåll. Byggtestet validerar täckning, JSON, språk, bildfiler och idempotens. Google avgör om något utökat sökresultat visas. CSP och spelens HTML-body ändras inte.

## Spelbeskrivningar och instruktioner
`seo/guides.json` innehåller en unik beskrivning, tre instruktionssteg, ett praktiskt tips och två relaterade kanoniska spellänkar per spel/språk. `scripts/build-seo-guides.mjs` placerar innehållet på informationssidor eller i befintliga Settings / How to play-dialoger på direkta spelsidor. Befintliga detaljerade regler och illustrationer bevaras; där de redan finns kompletteras de med tips och relaterade spel istället för att upprepas. Inga nya spelsidor eller ändringar av spelens main, regler, poäng, navigeringsknappar eller spelmotorer. Instruktionerna finns i statisk HTML och kan läsas av spelare via dialogen; sökmotorer avgör hur de behandlar innehåll i stängda dialoger. Uppdatera guiden om regler eller spelmekanik ändras. Byggtestet kontrollerar täckning, unika texter, giltiga kanoniska länkar och idempotens.

## Statisk startsida
`scripts/build-static-home.mjs` prerenderar den befintliga gäststartsidan direkt i index.html från samma mall och katalog som webbläsaren använder. Ingen separat SEO-layout. Inga användaruppgifter hämtas vid build. Under autentisering behålls den initiala startsidan; efteråt används befintlig gäst- eller personlig startsida. Hash-navigation, inloggningsreturer och övriga vyer är oförändrade. Den genererade noscript-listan länkar till alla kanoniska spel/språk. Vid nya spel och ändringar i gäststartsidan kör `node scripts/build.mjs` och committa uppdaterad index.html. Byggtestet verifierar att statisk markup matchar gästmall, kategorier och komplett fallback. Riktiga kategori- och katalogadresser införs separat.

## Indexerbara kategorisidor
`/games/<kategori>` byggs statiskt från samma spelkatalog, biblioteksmall och kort som Games. Kategoriernas unika titlar, beskrivningar och introtexter ligger i `seo/categories.json`. Kategorisidorna har canonical, social metadata, egen delningsbild och CollectionPage + ItemList. Alla spelkort länkar direkt till spelet; etablerade informationssidor och Mumlas engelska variant länkas separat. Befintliga hash-adresser fortsätter fungera. Kategorisidor återanvänder befintliga sök-, filter- och kontofunktioner efter JS-laddning. `/games` införs i nästa katalogsteg. För nya kategorier: uppdatera metadata, kör `npm ci --prefix scripts/seo-renderer` och `node scripts/render-category-images.mjs`, committa bilder och kör hela bygget. Sitemap inkluderar både spel och kategorier; spelspecifika SEO-tester använder fortsatt spelurvalet.

## Intern länkning
Startsidan och spelbibliotekets kategorival använder riktiga kategoriadresser. Äldre hash-adresser och underkategorier fungerar fortsatt. Kategorierna länkar till alla kanoniska speladresser och behåller direkta Play-länkar. Varje kanonisk spelguide länkar tillbaka till sin kategori och till två relevanta spel, även i den befintliga Settings / How to play-dialogen. De elva separata, noindex-spelsidorna behåller sin befintliga navigering. `scripts/check-internal-links.mjs` kontrollerar att samtliga kanoniska sidor nås från startsidan inom högst två vanliga HTML-länkar (utan noscript, stängda dialoger eller hash-länkar), och att automatiskt genererade guidelänkar och kategorilänkar pekar rätt. Testet avser den genererade HTML-strukturen, inte live HTTP eller webbläsarens funktionalitet.

## Komplett spelkatalog
`/games` är den kanoniska spelkatalogen och genereras från samma library-mall som tidigare. Befintlig kompakt standardvy, Daily/Weekly, sökfält, kategorier, sortering, progress och filtrering bevaras. En valfri A–Z-lista längst ned innehåller alla spel som riktiga Play-länkar, guider där dessa är separata samt Mumlas engelska variant. Listan fungerar även utan JavaScript. Sökning använder fortsatt befintlig gameSearchRank; byggtestet kontrollerar alla spelens namn och representativa sökord. Startsidan, dockens Games-länk och kategoriernas All leder till /games, medan /#games och äldre hashbokmärken fortfarande fungerar. Katalogen har egen metadata, canonical, CollectionPage/ItemList och återanvänder webbplatsens generella delningsbild. Ingen ny databas eller produktionsdependency. Sitemap omfattar nu katalogen också.

## About, Contact och FAQ
Tre riktiga statiska informationssidor genereras i `scripts/build-seo-information.mjs` från samma innehåll som äldre hash-vyer i `mobile-shell/shell.js`. De använder befintlig legal-design och V2-logotyp, unika metadata, self-canonical, social metadata och AboutPage/ContactPage/WebPage. FAQ är en vanlig WebPage utan löften om rich results. Kontaktsidan använder den befintliga adressen info@disco.games och mailto-länkar, inget formulär eller nytt datalager. Startsidan och Settings länkar till nya URL:er; gamla hash-vyer fungerar fortsatt. Privacy, Terms och Credits får riktiga About-länkar, juridiskt innehåll ändras inte. Sitemap och länktester inkluderar de nya sidorna.

## Automatiska SEO-regressionstester (steg 4)
SEO-workflowen kör hela Vercel-bygget för PR:er som ändrar sajtens kod, main-pushar och manuella körningar. En separat Chromium/WebKit-matris testar den genererade sajten i riktiga webbläsare: alla kanoniska URL:er och separata noindex-spelsidor utan JS, Mumlas hreflang, komplett A–Z-index, samt navigering, sökning, sortering, underkategorier, äldre hash-rutter och kontaktsidor i mobil/desktop. Skärmbilder och JSON-resultat bifogas workflowen. Testservern använder clean URLs och de explicita rewrites från vercel.json men är inte Vercel. All extern nätverkstrafik blockeras i browser-context; inga produktionskonton, autentiseringsuppgifter eller databasändringar. Faktisk HTTP/redirect-verifiering i produktion, Google-inloggning och Lighthouse hanteras separat. Browserberoendet är isolerat och installeras endast i CI, inte vid Vercel-build.

## Live HTTP-verifiering
`node scripts/check-seo-live.mjs` testar den publika produktionsdomänen med GET, utan konton eller cookies. Workflow `Live SEO HTTP verification` kan köras manuellt efter publicering. Kontrollerar sitemap, robots, samtliga kanoniska sidor, separata noindex-sidor, konfigurerade redirects, domänvarianter, 404 och ömsesidig hreflang. Rapporten sparas i `seo-test-results/live-http.json`. Lokala byggtester ersätter inte denna kontroll. Vid PR-körning ska produktionskatalogen fortfarande motsvara aktuell branch; kör om efter publicering om URL-listan ändras.

## Lighthouse och Core Web Vitals
Workflow `Lighthouse and field data audit` mäter den publika produktionssajten i mobil- och desktopläge med Lighthouse 12.8.2 och Chrome på GitHub Actions. Sex representativa sidor, en kall navigering per sida och enhet. HTML/JSON-rapporter och sammanfattningar sparas som artifacts. LCP, CLS och TBT är labbvärden; TBT är inte INP. Resultaten är en baslinje, inte hårda releasegränser. En separat PageSpeed Insights-fråga försöker hämta CrUX för startsida och origin utan API-nyckel; kvotfel och otillräcklig data rapporteras som otillgängligt, aldrig som noll eller godkänt. Ingen inloggning, svarsinlämning, ny produktionsdependency eller ändring av spel. Kör workflow manuellt efter relevanta prestandaändringar.

## Första prestandaoptimeringen
Den statiska gäststartsidan aktiveras direkt i befintlig DOM efter kontokontrollen. Inget extra gäst-HTML skapas; redan användbara Weekly-kort ersätts inte av ett extra mellanläge. Auth-, RPC- och spelregler ändras inte. Små gästetiketter har minst .8rem på mobil; Daily/Weekly-länkar använder synlig text som tillgängligt namn där status visas, och Sudoku-knappens namn omfattar båda synliga lägena. Browserregressionen verifierar att det ursprungliga gäst-elementet bevaras, veckolänkarna finns och startsidan inte har sidöverflöde. Lighthouse upprepar startsidan tre gånger och loggar detaljer för robots, fontstorlek och huvudtrådsarbete. Preview mäts bara om offentligt tillgänglig och rätt version; autentisering och CSP skiljer sig från produktion, så jämförelsen är inte en produktionsmätning. Vi ändrar inte CSP för att jaga en robots.txt-poäng: korrekt robots.txt är redan verifierad via HTTP.

Efter merge av ändringar i shell/startsida körs Lighthouse även på main. Jobbet verifierar att live-HTML refererar rätt asset-versioner och att innehållet i de versionerade shell-filerna matchar aktuell commit innan mätningen. Om produktionsversionen inte kan bekräftas avslutas kontrollen utan att rapportera gamla siffror som nya.

## Gamla speldomäner
`node scripts/check-legacy-domains.mjs` granskar gamla värdnamn och index.html-varianter med publika GET-anrop, inklusive hela redirectkedjan, slutstatus, canonical och noindex. Rapporten är diagnostisk eftersom gamla domäner deployas från separata repositories. Inga ändringar av DNS eller domänalias från huvudrepot. Kör `Legacy domain SEO audit` manuellt efter publicering i respektive gammalt repo. Den gamla Vercel-adressen granskas också men hanteras separat.

Den verifierade gamla produktionsadressen `guess-the-career.vercel.app` hanteras tillsammans med Careers gamla subdomän i det separata repot. Övriga Vercel-namn är endast kandidater: ett liknande domännamn är inte bevis på ägarskap. Teamalias som leder till Vercel SSO klassas som skyddade utan att följa inloggningslänken. `node scripts/check-legacy-domains.mjs --strict` ger felkod om någon av de tio bekräftade speladresserna inte når rätt indexerbara canonical via permanenta redirects. Dessutom ska /terms.html och /privacy.html på båda Careers-värdarna och mumla.disco.games gå direkt till /terms respektive /privacy på www.disco.games med 301 eller 308. Kandidater påverkar inte felkoden. Kör efter att alla fyra gamla projekt har publicerats.

## Vercel Web Analytics
The static build appends a small, same-origin consent bootstrap and an allowlist generated from released public pages. No Next.js or new production dependency. Preview/local origins never load the Vercel SDK; production only loads `/_vercel/insights/script.js` after explicit opt-in. Reject/withdraw is available on `/privacy#analytics`, preferences last 180 days, and GPC/DNT override consent. Only public page views and the Airports pilot events below are allowed; query-bearing URLs, unknown/private fragments, arbitrary referrers, OAuth and account/profile pages are excluded. The real Games/category/game document URLs are tracked; internal account views and search/filter interactions are not separately tracked. The policy describes the new processing. The final build step applies this after SEO validation; repeated application is idempotent. Speed Insights uses the same optional consent preference and documented HTML SDK queue (`window.si` plus `/_vercel/speed-insights/script.js`). Vitals are limited to public document loads; entering a private route or withdrawing consent suppresses buffered metrics. No Plus upgrade or billing setting changes. Verify both SDK endpoints and actual dashboard intake after deployment. Consent reduces coverage, so analytics visitors are not a complete traffic census. Review provider terms/retention and spending in Vercel before release.

### Optional round events · Airports pilot

A view is the existing page view. A round is one playable question. The first hint request, guess or skip counts as `game_start`. A server-confirmed correct, wrong or skipped result displayed to the player counts as `game_complete`. Completion is not a win. Navigation, filters, merely loading a round, and stale or rejected results never count as completions. No return-visitor tracking.

The only custom property is `game: "airports"`. Consent granted before this pilot remains valid for the previous measurements only. Opt in again on /privacy#analytics to include game events. No queue or replay for game events. Late SDK load, withdrawal, navigation or blockers can lower counts. Deduplication is in memory per displayed round, not across tabs or reloads. Compare aggregate counts only, never join to account data or Search Console.

For a future rollout, approve the game key, public path and definition of a round first. Extend the pilots map and consent disclosures, then create one `window.discoGameAnalytics?.('airports')` handle with the appropriate key for each new playable round. Call `start()` on the first action and `complete()` on the terminal result. Test repeated actions, restored games, retries and opt-outs before expanding. Do not pass answers, round IDs or player data.

After building, run scripts/seo-browser/analytics.mjs and scripts/check-airports.cjs in both Chromium and WebKit. Verify Vercel dashboard intake and billing after approved release. At $0.03 per 1,000 Web Analytics events before credits, 10,000 fully measured rounds add 20,000 events ($0.60). No Plus add-on required. See https://vercel.com/docs/analytics/limits-and-pricing.
