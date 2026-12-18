# Profilstatistik · granskningspaket för PR #41

## Verifierat från exporterna 93 och 94

Overall summerar befintliga poängkällor och exkluderar anonyma konton från publik rankning. What? och Va? saknas där och i offentliga profiler. Deras auktoritativa poäng är en rad per löst ord i vocabulary_private.completed, skild per spel. Patchen lägger endast till de två källorna. Den ändrar inga spelrader.

De verifierade datumen för de sex föreslagna poängadaptrarna är Career (created_at), Flag Quiz (completed_at), Airport (created_at), Guess the Movie, Guess the Artist och Football Kits (solved_at). Kandidaten kräver timestamptz, kontrollerar nycklar och stoppar vid direkta klientskrivrättigheter. Saknade eller framtida datum i historiska rader ger ingen backfill. Händelser framåt skrivs transaktionellt tillsammans med den ursprungliga spelraden och har en unik nyckel per användare, spel och poängobjekt.

Inventoryn visar dag i Mumla-varianterna, men ingen bekräftad intjäningstid. Exakta definitioner för kombinerad historik och vinst behöver läsas innan dagarna kan användas, och dagprecision ska lagras uttryckligen. Play-offs behöver källa för första perfekta slutförandet per upplaga, inte ett uppdaterat personbästa eller alla perfekta omspel. War behöver övergången till solved. Team Colors måste mappas per liga. Capitals behöver skilja en löst ledtråd från försök i bägge riktningarna. Övriga spel kräver verifierad förstapoängsnyckel och auktoritativ rundstart eller inskickat svar. En profilstatsrad som skapas vid besök är inte en spelsession.

**Status:** privat gemensam modell för 26 spel, preliminära poängadaptrar för sex daterade källor och för ny poäng/nya rundor i de två ordspelen. Återstående 18 spel har inga installerbara fångstadaptrar i paketet. Historik där datum är känt kan markera bekräftat spelade dagar. Saknade datum blir inte nollor. Games tried förblir okänt tills poänglösa försök och faktisk historiktäckning har verifierats. Gästens all-time total saknar verifierad samlad källa i exporten.

## Körordning för granskning

1. **00_readonly_remaining.sql** är den enda ytterligare produktionsinventeringen som behövs nu. Exportera dess samlade resultat privat. Den läser definitioner, kolumner, nycklar, trigger- och behörighetsmetadata utan att hämta spel- eller kontorader.
2. **01_private_history.sql** skapar privat databasschema. Kontoborttagning via auth.users kaskaderar till händelser och försök. Den befintliga kontoraderingens väg verifieras med exporten innan release.
3. **02_reviewed_scoring_sources.sql** och **02b_vocabulary_capture.sql** är transaktionella kandidater för de angivna källorna. Granska verkliga skrivvägar och ägarskap först. Installera och verifiera i isolerad miljö innan beslut om produktion.
4. **03_vocabulary_leaderboards.sql** är en oberoende korrigering, låst till exakta definitioner från export 94. Kan granskas separat. **90_rollback_vocabulary.sql** återställer exakt exportens två funktioner med motsvarande skydd mot samtidiga ändringar.
5. **04_profile_activity.sql** är kontobunden. Veckan börjar måndag UTC. En aktiv dag innehåller minst en positiv poänghändelse. En pågående poänglös dag bryter inte sviten. Rank visas först vid komplett veckotäckning. Kalendern markerar verifierat spelade dagar även när andra dagar är okända. Sätt aldrig coverage manuellt före fullständig inventering.
6. **05_verify.sql** är skrivskyddad. **91_disable_capture.sql** tar bort fångsttriggers och profil-RPC men behåller historiken privat. Stängning skapar en täckningslucka som måste beaktas före återaktivering. Kör separat godkännande för eventuell framtida radering.

Testfixturen använder definitionerna från export 94 och lokala tabellstubbar. Ingen produktionsanslutning, deployment eller merge.

## Utförda tester

Lokal PostgreSQL 17 körde inventeringen, 01–05, test_local.sql samt båda rollback-stegen. Testade import av verifierat datum, utebliven backfill för NULL-datum, dubblettskydd, ordspelspoäng i båda publika RPC:erna, registrerat försök utan poäng, ofullständig täckning och kaskadradering av de nya raderna. test_fixture.sql är endast för en tom lokal databas. test_local.sql körs efter migreringarna i en sådan databas med en testanvändare, en daterad Career-rad och en odaterad Flag Quiz-rad. I den lokala körningen var UUID 10000000-0000-0000-0000-000000000001, Career-nyckeln same, datumet föregående UTC-dag och Flag Quiz datum NULL. Tester ersätter inte granskning av produktionsprivilegier och auktoritativa skrivvägar.
