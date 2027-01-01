# Daily Disco · PR 229

**NO-GO för produktionsaktivering** tills autentisering och last har verifierats i en komplett stagingmiljö. Inga produktionsändringar.

## Verifiering 31 december 2026

Nätverksisolerad Docker, supabase/postgres 17.12.0.013, tom databas dd229. Återställde databasschemat från 29 december, pussel, scheman och spelregister. Inga privata användarrader, hemligheter eller externa tjänster. Lokalt ägarskap för eventtriggern ensure_rls. 118 funktionsdefinitioner för de nio spelen matchade produktionens vid kontroll. Detta är en schema- och spelkopia med testkonton. Den saknar komplett anonymiserad historik och tjänster som GoTrue, Google OAuth och PostgREST.

- Tango och Zip jämför inskickad bräda med serverlösning. Queens validerar rad, kolumn, region och närhet, med gårdagens schemanyckel för dagens svenska pussel. Minesweeper beräknar varje drag och vinst på servern. Hashi och Skyscrapers jämför lösningen. Akari normaliserar markeringar före jämförelse. Sudoku Daily verifierar givna siffror och lösning. Killer Sudoku Daily kontrollerar även burarna. Båda nivåerna testade för alla nio.
- flows.sql körde riktiga RPC-anrop som authenticated. Gäst, uppgradering med samma UUID, kontobyte, profil, ranking och radering passerade. 18 ordinarie poäng och två bonuspoäng. rejections.sql verifierade bland annat förlust, ogiltiga val, dubbelinlämning, utloggad läsning och blockerade direktskrivningar. Inloggningsbyten i webbläsaren använde simulerade sessioner.
- boundaries.sql bytte endast tidskällorna i en återställd testtransaktion. 28 bonusutdelningar under 14 speldagar, inklusive årsskifte och båda svenska sommartidsövergångarna. 14 bonuspoäng på en komplett vecka. Bonusens dag, vecka och månad följer Stockholm i rankingen. Övriga spel behåller UTC. Profilens veckoplacering följer rankingen. UTC-kalendern visar bonusen först vid UTC-midnatt.
- parallel_flows.py körde tre omgångar med 18 parallella spelsessioner och fyra samtidiga ändringar av spelvalet. 20 poäng varje gång, noll observerade deadlocks. Första sparade draget i ett kompatibelt spel låser dagen.
- benchmark.sql mätte lokal SQL-tid i ms, 500 testkonton och 5 000 ordinarie poängrader, 20 uppvärmningar och 100 mätningar per rad. Sista varma körningen före och efter. Ingen nätverkstid eller realistisk produktionslast.

| Operation | Före median / p95 | Aktiv median / p95 |
|---|---|---|
| Tango första sparning | 0,095 / 0,153 | 0,201 / 0,319 |
| Tango nästa sparning | 0,056 / 0,069 | 0,135 / 0,164 |
| Totalranking vecka | 2,800 / 3,133 | 2,763 / 3,051 |
| Totalranking alla tider | 1,567 / 1,970 | 1,620 / 2,136 |

## Testmiljö

Kör endast mot en tom lokal dd229 över Unix-socket i Docker utan nätverk. Använd psql -X -v ON_ERROR_STOP=1 -f med benchmark.sql före och efter install.sql. Installera som postgres. Enbart i denna testdatabas kan testadministratören sätta enabled=true och first_day till dagens Stockholmsdatum för omedelbara tester. Kör flows.sql, rejections.sql, boundaries.sql och screen-fixtures.sql som lokal testadministratör. Kör python3 parallel_flows.py CONTAINER från samma katalog. Endast install.sql, schedule.sql, pause.sql och isolate-triggers.sql är driftfiler. Övriga filer är testfiler. Se SEO.md för det separata byggfelet.

## Lanseringsordning efter godkännande

1. Kontrollera återställningsbar backup, aktuella funktionsdefinitioner, rättigheter och att inga andra migreringar ändrat de sju läsrutinerna. Verifiera riktiga gästsessioner, OAuth-länkning, byte, utloggning och radering genom staging-API samt last med representativ historik. Granska skyddad Vercel Preview.
2. Kör install.sql en gång som ägaren postgres i ett lågtrafikfönster. Använd psql -X -v ON_ERROR_STOP=1 -f scripts/daily-disco/install.sql mot den uttryckligen godkända miljön. Kontrollera SELECT * FROM daily_disco_private.release för enabled=false och first_day=infinity. Kontrollera sju poster i daily_disco_private.originals. Vid avvikelse stoppa. Kör aldrig en hel katalog.
3. Verifiera vanliga sparningar och ranking med bonus avstängd. Publicera godkänd frontend. Först efter separat aktiveringsbeslut kör schedule.sql med samma psql-flaggor. Verifiera returnerat datum, nästa midnatt i Europe/Stockholm. Inga retroaktiva bonusar.
4. Kontrollera första rundan, poäng per nivå, veckoranking, fellogg och p95. Stoppa vid avvikelse.

## Rollback

Kör pause.sql som postgres för att stoppa nya bonusar och blockera ändring av spelval. Återställ tidigare frontenddistribution. Vid problem i sparvägen kör därefter isolate-triggers.sql. Kontrollera SELECT count(*) FROM pg_trigger WHERE tgname='daily_disco' AND tgenabled='D' för 11 och verifiera vanlig sparning. Både paus, schemaläggning och triggerstopp provkördes lokalt. Redan påbörjade transaktioner kan slutföras. Behåll poäng, läsrutiner och historik. Efter triggerstopp krävs granskad korrigering före återstart. Om läsrutiner måste återställas, jämför originals.installed med aktuell definition och gör separat granskad återställning så att intjänade poäng förblir synliga.

## Extra CI-repetition (PostgreSQL 17.6)

`.github/workflows/daily-disco-isolated.yml` kör driftfilerna i en ny, nätverksisolerad PostgreSQL 17.6-container med en helt syntetisk minsta schemafixture. Ingen produktionsdata, hemlighet, OAuth-token eller produktionsanslutning används. Fixturedata: 114 konton, 70 poängregistrerande konton, 10 640 ordinarie poängposter, 43 spel-ID:n och ojämnt fördelad historik (max 1 331 per konto). Kontrollera före/efter-mätningar i GitHub Actions-loggen. Testet kör installation avstängd, schemaläggning, syntetiska källskrivningar för båda nivåerna, dagslåsning, kontrollsumma av tidigare poäng, backup med pg_dump och restore till en separat databas, samt paus och triggerisolering. Dumpen förstörs efter körningen.

Detta är ett komplement till tidigare tester av verkliga spel-RPC:er. De sju gamla läsrutinerna är uttryckligen syntetiska motsvarigheter, inte produktionsfunktionerna. Tiderna visar bara prestanda för fixturefrågor, inte full produktionslast; återställningen gäller enbart testdatabasen. Testet är inte bevis för återställning av produktionsbackup, fullständig Supabase 17.6-kompatibilitet, PostgREST eller Google OAuth. De återstående release-gates i lanseringsplanen gäller fortfarande. Kontrollera faktisk körstatus i PR innan resultat godkänns.

## Auth/API-repetition

[Godkänd körning 52953159733](https://github.com/discodiscosson/disco-games/actions/runs/52953159733): riktiga isolerade GoTrue- och PostgREST-tjänster, PostgreSQL 17.6, två syntetiska konton, anonym JWT, separata spelval, ogiltiga val, e-postbaserad kontouppgradering med bevarat UUID, sessionsförnyelse, inloggning, utloggning och FK-cascade vid Auth-adminradering. Detta är inte ett Google OAuth-test och inte ett test av produktionsfunktionens kontoraderings-API. Fullständig Google callback/linkIdentity i en privat stagingmiljö är kvar.

## Lokal full-schema-repetition utan Codex

`bash scripts/daily-disco/rehearse-local.sh <lokalt-container-id>` automatiserar en ny körning av de tidigare riktiga 18 spellägena, avvisningsfallen, gränsdatum, samtidiga anrop och full-schema-benchmark med korrigerad migration. Den förutsätter en redan återställd, tom och disponibel Supabase-klon med pussel/scheman och databasnamnet dd229, PostgreSQL 17 och Docker-nätverksläge none. Den vägrar en aktiv nätverksanslutning, tidigare Daily Disco-installation eller befintliga auth-, profil- eller poängrader. Kör aldrig mot en kopia med riktiga spelarkonton. Container måste startas lokalt innan körningen. Den installerar bara i den angivna testklonen, skapar en syntetisk färdig runda, provar lokal pg_dump/pg_restore till en separat temporär databas, kontrollerar poäng och rättigheter och pausar sedan funktionen. Backupfilen lämnar aldrig datorn. Testklonen blir modifierad och får inte senare återanvändas som ren ingång utan ny återställning.

### Resultat av ny privat repetition, 31 december 2026

Ägaren rapporterade en lyckad logisk produktionsbackup och provåterställning i en nätverksisolerad Docker-container. Ett lokalt ägarbyte för eventtriggern ensure_rls krävdes; tillfällig superuser-behörighet för postgres togs bort igen. Detta gäller databasarkivet, inte hela Supabase-tjänstens externa konfiguration. Från schemat och en uttrycklig allowlist med pussel- och registerdata skapades en tom separat dd229 utan riktiga konton eller poäng. Repetitionen vid 6332c43 passerade 18 riktiga spellägen, avvisningsfall, kalendergränser, tre omgångar à 22 samtidiga anrop och benchmark-stegen. En felaktig SQL-avgränsare i testskriptets sista verifiering korrigerades vid 4d59be9. Ägaren körde sedan --resume-restore med godkänt resultat: två bonuspoäng bevarade efter testbackup/restore, sju oförändrade installerade funktionsdefinitioner och 11 avstängda speltriggers efter paus och isolering. Se PR-kommentar 8253784469.

### Representativt lastprov (godkänt)

`bash scripts/daily-disco/history-benchmark.sh LOCAL_OFFLINE_CONTAINER` använder den redan godkända, pausade dd229-repetitionen. Från den separata lokala backupdatabasen läses endast grupperade antal per spel och åldersintervall (0–6, 7–29, 30+ dagar); inga konton, award keys, profiler eller tokens kopieras. Den bygger 114 påhittade konton, en modellerad ojämn poängfördelning för 70 poängregistrerande konton, dubbel arkiverad historik och dagens 18 verkliga solver-anrop per poängregistrerande konto. Den jämför median och p95 för sparning, totalranking (dag/vecka/månad/all-time), hem och profil med de sju ursprungliga läsrutinerna respektive de installerade rutinerna plus 14 syntetiska perfekta bonusdagar per poängregistrerande konto. Bonusdagarna är lastfixture, inte historiska spelbevis. Ändringar i testdatabasen återställs genom ROLLBACK och slutkontroll. Detta är sekventiella lokala SQL-mätningar med modellerad historik; inte nätverksprestanda eller fullständig kopia av varje annat spels historiska spelrader.

**Resultat: PASS vid f08051c, 31 december 2026 (ägarens Terminal-utskrift).** 114 testkonton, 70 poängregistrerande konton, 43 historiska spel-ID:n, 10 650 modellerade historikrader, 1 260 genomförda ordinarie spellägen (11 910 ordinarie poäng totalt), plus 1 960 syntetiska bonuspoäng i aktiv fas. 100 mätningar per läsoperation och 40 per sparoperation efter uppvärmning. Alla slutkontroller inklusive ROLLBACK passerade.

| Operation | Före median / p95 (ms) | Aktiv median / p95 (ms) | p95-ökning (ms) |
|---|---:|---:|---:|
| Totalranking alla tider | 2.242 / 2.387 | 2.147 / 3.690 | +1.303 |
| Totalranking dag | 1.945 / 1.991 | 2.249 / 2.561 | +0.570 |
| Totalranking vecka | 1.979 / 2.033 | 2.352 / 2.667 | +0.634 |
| Totalranking månad (modellerad täckning) | 2.271 / 2.340 | 2.794 / 3.345 | +1.005 |
| Profil | 1.666 / 2.036 | 2.163 / 2.637 | +0.601 |
| Hem/snapshot | 1.087 / 1.175 | 1.298 / 1.953 | +0.778 |
| Tango första sparning | 0.062 / 0.079 | 0.220 / 0.288 | +0.209 |
| Tango nästa sparning | 0.046 / 0.056 | 0.184 / 0.293 | +0.237 |

Alla aktiva p95-värden ligger under 4 ms lokalt; största uppmätta p95-ökning är 1,303 ms för totalranking alla tider. Sparningens relativa kostnad ökar tydligt från mycket låga basvärden, men absolut ökning är högst 0,237 ms. Bedömning: det representativa lokala lastprovet är godkänt för nuvarande spelvolym. Detta är inte ett uppmätt produktions-SLA, samtidighetslastprov i stor skala eller fullständig API-latens. Följ p95 och sparfel efter eventuell lansering.

Båda faserna bekräftade verklig historiktäckning från 2026-12-19: dag och vecka tillgängliga, december månadsrankning korrekt otillgänglig. För att mäta själva månadsfrågan modellerades komplett månadstäckning enbart inom den återställda syntetiska testtransaktionen. Produktionshistoriken har inte ändrats.

Google OAuth-implementationens diff har granskats: auth.js ändrar endast den befintliga begränsade POST-allowlisten för Daily Disco. Google callback och linkIdentity behöver fortfarande verifieras i separat staging med verkliga testidentiteter. E-postuppgradering via verkliga Auth/API-tjänster är redan verifierad, men ersätter inte Google-testet. Aktivering är fortsatt NO-GO tills återstående release-gates är dokumenterat godkända. Skicka inte dumpfiler, lösenord eller tokens till GitHub eller chatt.


### Lokalt Google OAuth-test (verklig körning godkänd med manuell omladdning; callback-fix ska retestas)

`google-staging.sh` skapar en ny disponibel lokal PostgreSQL 17.6/GoTrue v2.200.0/PostgREST v14.18-miljö med CI:s syntetiska minimumschema och den riktiga Daily Disco-migrationen. Den läser aldrig produktionsbackup, befintliga testkloner, produktionsnycklar eller produktionskonton. Den kräver en ny Google OAuth-klient av typen Web application med endast callback `http://127.0.0.1:54321/auth/v1/callback` och vid behov JavaScript-origin `http://127.0.0.1:54321`. Använd ett separat Google-testkonto. Hämta klientens JSON lokalt från Google Auth Platform; dela aldrig filen eller hemligheten.

Kör `bash scripts/daily-disco/google-staging.sh /lokal/sökväg/klient.json` och öppna `http://127.0.0.1:54321/` i ett privat webbläsarfönster. Följ knappen steg för steg med samma Google-testkonto, inklusive länkning av gäst A, ny inloggning och länkning av gäst B till ett redan befintligt konto. Testet verifierar separat spelval, bevarat UUID och att båda spelvalen överlever kontobyte samt utloggning. Avsluta med Ctrl-C. Container, tillhörande volymer och tillfälliga hemlighetsfiler tas bort. Stäng det privata fönstret. Klient-JSON är kvar på ägarens dator och kan återkallas i Google Auth Platform efter testet.

Browserharnessen kör kandidatens faktiska auth.js med lokala ersättningar av origin, anon-nyckel, lokal cookie-scope och separat testlagringsnyckel, samt den faktiska validDailySelection från home.js. SDK-version och SRI kontrolleras mot kandidatens låsta CDN-version. Ingen produktionskod eller preview-behörighet ändras. Detta är inte identiskt med produktionsdomänens Secure/Domain-cookie eller fullständigt spelskal; den tidigare full-schema-repetitionen och de syntetiska UI-testerna är separata bevis. Ägarens skärmbild 31 december 2026 kl. 13.45 visar PASS för verklig Google OAuth/PKCE, gästlänkning med samma UUID, samma Daily Disco-spelval och utan provider-tokens i delad session, ny Google-inloggning, separat gäst B, kontobyte till befintligt konto med båda spelvalen kvar på rätt identitet och slutlig utloggning. Testmiljön körde 6d36f39. Efter första lyckade länkningen fastnade sidan på Verifierar session; manuell omladdning gjorde att testet kunde slutföras. En sannolik orsak är att callbacken städar URL till /#profile och finishGuestLink sedan använder location.replace med samma hash, medan startShellAuth avslutar initieringen i väntan på en ny dokumentladdning.

Commit 96ce88f inför explicit dokumentomladdning för verifierade Google-återkomster till samma origin/path/query, inklusive gästlänkning, kontobyte och Home, utan ändrade behörigheter eller tokenvalidering. 5060ca2 uppdaterar cacheversionen. Regressionstestet check-google-return.cjs anropar kandidatens verkliga callbackfunktioner i en nätverksfri VM med simulerade sessioner och navigation; CI kör testet. Korrigeringen är ännu inte verifierad i den riktiga Google-testmiljön. Retesta utan manuell omladdning, kontrollera CI och gör separat aktiveringsbedömning. Ingen produktionsändring eller merge.
