# Lokala kontroller

Kör från rotkatalogen på en betrodd kopia utan produktionsinställningar eller privata testadaptrar. Python 3, PostgreSQL 17 (bin i PATH eller Postgres.app), Node 22 eller senare och Playwright med installerade motorer behövs. Ange DISCO_PLAYWRIGHT_MODULE för extern installation. Kör bara granskad kod.

```sh
python3 .github/security/model.py
python3 .github/security/history.py
node .github/security/check.cjs
node .github/security/headers.cjs
```

Modellen skapar en ny temporär datakatalog och privat Unix-socket utan TCP. Den tar inga anslutningsargument. SQL-filen är en testmodell och ska bara köras av model.py. Den bygger på separata roller och påhittade rundor. Den verifierar varken produktionspolicyer, tokenhantering eller serverkod.

Historikprovet räknar ett begränsat urval nyckelmarkörer i tillagda textrader på lokala Git-referenser. Det visar inga träfftexter. Det täcker exempelvis inte binärfiler, externa arkiv eller alla tokenformat. Utred signaler privat. Rubriktestet använder en avlyssnad testdomän med lokala CSP-rapporter. Ingen rapportmottagare är konfigurerad på webbplatsen.

Kör följande endast i en separat ren byggkopia eftersom bygget genererar HTML. Använd en lokalt tillgänglig Playwright-installation även för scripts/seo-browser.

```sh
set -e
node scripts/build.mjs
for engine in chromium webkit; do
  for test in public-player profile-calendar leaderboards; do
    node "scripts/check-$test.cjs" "$engine"
  done
  node scripts/seo-browser/analytics.mjs "$engine"
done
```

För spelprov används exempelvis `node scripts/check-sudoku.cjs chromium --killer`. De speltester som använder fixture-analytics simulerar ett tidigare nej. Samtycke och återkallelse testas separat.

## Inför eventuell aktivering

pr.yml.example är inaktiv. Kontrollera runnerkostnad, paketåtkomst, PostgreSQL-binärer och godkända Actions-versioner före aktivering. Lås Actions till verifierade commit-id:n vid införandet. Kör utan hemligheter och med läsrätt på pull_request. Använd inte pull_request_target för att köra bidragskod. Granska rapporter privat. Kontrollera licens och befintligt CodeQL-skydd innan ny SAST aktiveras. Kör inte SQL-modellen med privilegierad systemanvändare.
