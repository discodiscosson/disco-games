# Gemensam poäng- och aktivitetshistorik · PR #41

## Körordning för granskning

- **00_readonly_final.sql** inventerar kvarvarande SQL-definitioner för kontoradering och Mumlas puzzeldatum. Edge-funktionen för kontoradering kräver separat verifiering av att den faktiskt raderar auth.users. CSV 95 bekräftar Mumlas befintliga raderingstrigger på auth.users. Nya rader har främmande nycklar med ON DELETE CASCADE dit.
- **01_private_history.sql** skapar privat poäng- och försöksregister för 26 spel. Paketet förutsätter att tidigare granskningskandidater inte har installerats. Om schemat redan finns stoppar filen innan ändringar. Kör hela ordningen lokalt eller i godkänd testmiljö före produktion.
- **02_activate_all_games.sql** fyller på historiken och kopplar samtliga 26 spel i en transaktion. Den validerar exporterade RPC-definitioner, kontrollerar direkta klientprivilegier och låser berörda poängtabeller under installation och backfill. Befintliga RPC-signaturer och roller behålls. För en deployment som löper över UTC-midnatt, justera gränsen till första hela UTC-dagen med komplett insamling innan statistik används.
- **03_vocabulary_leaderboards.sql** granskas separat. What? och Va? adderas till Overall och offentliga spelarprofiler från deras befintliga lösta frågor.
- **04_profile_activity.sql** installerar den kontobundna profil-RPC:n. **05_verify.sql** är skrivskyddad och kontrollerar täckning och behörigheter.

## Regler och täckning

- Ett unikt poängobjekt per konto och spel ger en händelse. Befintliga completion-rader laddas in utan att ändra poängkällor. För sex källor hämtas verifierade historiska tidsstämplar. Undaterade historiska poäng bevaras med NULL i earned_at. Indikatorer som round_started_at och Last_seen används aldrig som poängtid.
- Play-offs kopplas till personbästa: första gången upplagans maxpoäng nås ger en poäng. Matchpoäng och perfekta omspel skapar inga extra poäng. Team Colors använder fyra separata spel-ID:n. War fångar första övergången till solved. Capitals använder samma iso2-nyckel i båda riktningarna.
- Mumla SWE:s arkiv och live sammanförs en gång via den exporterade combined_plays-vyn. Historiska pusseldagar har separat dagprecision och räknas inte som verifierade UTC-dagar. Nya vinster registreras från själva svarsfunktionerna för SWE och ENG med verklig tid. Den befintliga funktionen avgör vilket pusseldatum som gäller. Inga antaganden om tidszonen för mumla.today() eller mumla_eng.today() behövs för nyregistrering. En verifierad pusseldag saknar fortfarande tillräcklig precision för historisk UTC-aktivitet.
- Games tried fångas först när den auktoritativa servern godtar ett svar, en aktiv skip eller ett matchval. Sidbesök, automatiskt utfärdade rundor, filterbyten och Flip räknas inte i sig. Historiska bevis är poäng, verifierade felrader, faktiska matchval och sparade Mumlagissningar. Bekräftat antal visas med ≥ när äldre poänglösa försök kan saknas.
- Måndag och dygnsgränser följer UTC. Kalenderrutor blir grå först när dagen har komplett täckning och saknar poäng. Positivt verifierade händelser kan visas före gränsen. Svit beräknas över sammanhängande poängdagar, och en pågående poänglös dag bryter inte sviten. Veckorankning blir tillgänglig först när hela veckan omfattas. All-time hämtas från befintlig Overall Leaderboard för placerade registrerade konton, även efter den separata ordspelspatchen. Gästers samlade total saknar en motsvarande verifierad källa i de publika RPC:erna.
- Ändra inte policyer eller källdata för att tvinga igenom en förkontroll. Säkerställ särskilt att de faktiska produktionsrättigheterna motsvarar exportens ACL. Backendregister exponeras inte mot klienten.

## Återställning

**90_rollback_vocabulary.sql** återställer de två leaderboard- och profilfunktionerna från exporten om deras granskade version fortfarande är installerad. **91_disable_capture.sql** återställer de ändrade svarsfunktionerna, stänger händelsefångst och avlägsnar profil-RPC:n utan att ta bort registrerad historik. Täckningen markeras som ofullständig vid avstängning. Återaktivering behöver granskas separat om en lucka uppstått. Säkerhetskopiera före tillämpning efter godkännande.

## Utförda tester

Lokal PostgreSQL 17 med tabellfixtur från CSV 95 och de exporterade RPC-definitionerna körde 01, 02, 03, 04, 05 samt 90 och 91. Testade poängkällor för alla 26 spel genom auktoritativa källrader, inklusive War-övergång, perfekta Play-offs, båda ordspelen och alla Team Colors. Båda Mumla-svarsfunktionerna kördes med lokala uppslags- och bedömningsstubbar. Testade deduplicerat svenskt arkiv, poänglöst giltigt försök, oförändrade gamla datum, delad veckoplacering, UTC-kalender, dagssvit med poänglös idag respektive aktivitet idag och kaskadradering. Det är inte ett fullständigt omspel av varje produktions-RPC eller autentiseringsleverantör.

För reproduktion i en tom testklusterdatabas: ladda test_fixture.sql och test_seed.sql, kör migrationsfilerna 01–05 och därefter test_local.sql samt rollback 90–91. Fixture använder check_function_bodies=off vid laddning av exporterade funktioner eftersom orelaterade beroenden inte återskapas. Den ska aldrig köras i produktion.
