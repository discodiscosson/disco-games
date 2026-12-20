# Car Plates draft review

Car Plates uses typed country names, the shared keyboard, and an accent-insensitive suggestion list that submits on selection. A blank Enter skips. A server-authoritative 20-second round uses the shared timer. Correct responses add at most one point per country across Standard, Easy and Daily. Easy focuses on visually distinctive supplied drafts. The Daily Challenge uses the same plate for everyone and changes at 00:00 UTC. Missing or ambiguous source data is documented separately.

The public branch contains the game and site integration. The private companion ZIP contains the 170 SVG drafts, references and credits, country-to-image mapping, SQL and test instructions. Install the review SVGs into `play/car-plates/plates/` locally. The directory is ignored in Git on purpose. The browser test can also use its synthetic SVG with no private files. A real production deployment requires an approved static-asset distribution or build step so the same-origin images resolve. The branch does not deploy automatically.

## Review gates

- The supplied files are illustrative drawings. The source manifest marks 46 format-only and seven dated or regional drafts. Validate those against current passenger registrations.
- The artwork scan found an identical SVG shared by Cyprus, Lithuania and Malta after national markers were removed. Source review is required for clearly distinguishable replacements. Very similar templates are also noted privately.
- The supplier flagged eight source images for rights review. Attribution and any applicable ShareAlike obligations must travel with the distributed artwork. Review notes and all original source metadata are in the private package. No plates or answer mappings are published in GitHub.
- The current Flag Quiz frontend has no difficulty selector. The review version uses the site's Easy/Standard pattern and keeps the 20-second round in either mode.
