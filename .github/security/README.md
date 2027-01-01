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

## PR-kontroller

security-checks.yml använder en vanlig Ubuntu-runner, endast läsbehörighet, ingen uppladdning av artefakter och inga projektuppgifter från GitHub Secrets. Vid PR kontrolleras versionshistorik, låsfil, npm audit, syntax, webbläsarkonfiguration, spelstatus, kontobyte, Google-retur och PostgreSQL-modellen. Stöd för manuell körning finns när arbetsflödet ligger på standardgrenen.

Det tidigare exemplet pr.yml.example är historiskt och ska inte aktiveras separat. Ingen fullständig SAST eller extern säkerhetstjänst ingår. Kör npm audit från scripts/seo-renderer. Kontrollera fel privat eftersom en otillgänglig tjänst också ger underkänt resultat.
