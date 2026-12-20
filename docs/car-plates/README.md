# Car Plates draft review

Car Plates uses typed country names, the shared keyboard, and an accent-insensitive suggestion list that submits on selection. A blank Enter skips. The current question and progress are saved on the server, so players can leave and return. A correct answer adds one point per country, up to 170. The shared deck cycles through unresolved countries.

The public branch contains the game and site integration. The private companion ZIP contains the 170 SVG drafts, references and credits, country-to-image mapping, SQL and test instructions. Install the review SVGs into `play/car-plates/plates/` locally. The directory is ignored in Git on purpose. The browser test can also use its synthetic SVG with no private files. A production deployment needs the approved SVGs available as same-origin assets. The branch does not deploy automatically.

## Artwork review

- Cyprus keeps the long format. Lithuania and Malta now use distinct, documented compact dimensions. [Lithuanian format](https://sede.agenciatributaria.gob.es/Sede/en_gb/ayuda/manuales-videos-folletos/manuales-practicos/manual-transito/parte-ii-estatuto-mercancias/ii_8-anexos/ii_8_3-prueba-estatuto-aduanero-vehiculos-union.html), [Transport Malta](https://www.transport.gov.mt/land/vehicles/registering-and-licensing-a-motor-vehicle/number-plates-808)
- The source manifest marks 46 format-only and seven dated or regional drafts. Validate those against current passenger registrations. Several designs still look similar once country marks are omitted.
- The supplier flagged eight source images for rights review. Attribution and any applicable ShareAlike obligations must travel with the distributed artwork. Review notes and all original source metadata are in the private package. No plates or answer mappings are published in GitHub.
