# Car Plates draft review

Car Plates uses typed country names, the shared keyboard, and an accent-insensitive suggestion list that submits on selection. A blank Enter skips. The current question and progress are saved on the server, so players can leave and return. A correct answer adds one point per country, up to 170. The shared deck cycles through unresolved countries.

The public branch contains the game and site integration. The private companion ZIP contains the 170 SVG drafts, references and credits, country-to-image mapping, SQL and test instructions. Install the review SVGs into `play/car-plates/plates/` locally. The directory is ignored in Git on purpose. The browser test can also use its synthetic SVG with no private files. A production deployment needs the approved SVGs available as same-origin assets. The branch does not deploy automatically.

## Artwork review

- Cyprus keeps the long format. Lithuania and Malta now use distinct, documented compact dimensions. [Lithuanian format](https://sede.agenciatributaria.gob.es/Sede/en_gb/ayuda/manuales-videos-folletos/manuales-practicos/manual-transito/parte-ii-estatuto-mercancias/ii_8-anexos/ii_8_3-prueba-estatuto-aduanero-vehiculos-union.html), [Transport Malta](https://www.transport.gov.mt/land/vehicles/registering-and-licensing-a-motor-vehicle/number-plates-808)
- The source manifest marks 46 format-only and seven dated or regional drafts. Validate those against current passenger registrations. Several designs still look similar once country marks are omitted.
- The private package records source credits, licence terms and the illustration provenance confirmed by the project owner. Any applicable attribution and ShareAlike obligations must travel with the distributed artwork. The artwork and answer map remain private during the review.

## Launch preparation

The private review package contains the per-country fact and rights record, canonical Commons metadata and a launch runbook. All 170 source references resolve and their recorded licence labels match the supplier manifest. The reference licence and the right to publish the supplied drawing are assessed separately. There are independent replacement drawings where the original reference-image authorship was unclear. The audit records 13 approved formats and 157 pending. The automated comparison is a starting point for the remaining passenger format checks.

Hungary and Tajikistan have revised serial layouts in the private art package. [Hungarian 2022 format](https://mabisz.hu/wp-content/uploads/2022/08/New-Hungarian-Registration-Plates.pdf), [Tajikistan plate series](https://kapo.tg.ch/public/upload/assets/139201/License%20plate%20Guide%20Asia%202023%20ENG%20ROADPOL.pdf#page=133)

For release, build the private approval record and export an asset-only archive. Then add the approved SVGs and the public credit page to this PR. Keep the answer map, SQL and audit files private. The staged archive uses only the existing same-origin image locations, so it can ship through the normal Git-based Vercel deployment. Back up the target database, verify the read-only preflight, apply the reviewed migrations in order and run the read-only postflight before approving merge. Leave this PR as a draft while any asset is blocked.
