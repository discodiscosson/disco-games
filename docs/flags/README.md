# Flags album

The existing /play/flags page starts with the account album. Counts come from get_flag_list and flag_completed. On review the catalog contained 197 national flags across six continents, 358 flags in 15 regional collections and 25 Swedish coats of arms. Finished collections are read-only. Free flags count as collected and retain the existing award behavior. They are separate from correct guesses in the summary.

A continuous collection session stores its selected collections, attempted IDs, outcomes and current request ID under the verified user ID in local storage. There is no ten-question cap; missed flags return after other remaining flags have been tried. The session ends only when no eligible flags remain. Existing ten-question checkpoints resume without their old limit. Resume works on the same browser. Starting a new collection replaces that checkpoint. Collection selection is through the album; Settings retains answer reveal, reward controls and credits only. Missed and completions are server-side. Legacy attempts do not identify missed flag IDs, so Missed starts empty. Skip resets the streak and records a miss without registering a guess or reward day. The old Show answers preference controls automatic reveal. The player can always reveal a miss from the result sheet.

## Backend and rollout

Use the separate private package before enabling this frontend. The additive flag_album RPC uses the existing quiz_deck_next selection, checks the active turn and delegates guesses and redemptions to submit_flag_guess and use_free_flag. One receipt per player supports reloading after a lost response. An old client can still use the original functions. No ranking changes, new awards, updates to existing flag art or backfill. Restore the earlier frontend before disabling the new endpoint.

## Artwork

All 197 previous national SVG viewBoxes were 640 × 480. The private overlay uses [country-flags](https://github.com/hampusborgos/country-flags/tree/c09927e63705529bbf59ca6684cd9b23225dddad), retaining original IDs. Regional flags and heraldry still use get_flag_svg. Only six manually checked national flags display the proportions label. The [ratio reference](https://en.wikipedia.org/wiki/List_of_aspect_ratios_of_national_flags) gives height to width.

| Flag | Height to width |
| --- | --- |
| Switzerland and Vatican City | 1 to 1 |
| Nepal | approximately 1.219 to 1, two pennants with transparent exterior |
| Qatar | 11 to 28 |
| United States | 10 to 19 |
| Eritrea | 1 to 2 |

The old Eritrea SVG used #B4D7F4. The overlay matches the [Commons color table](https://commons.wikimedia.org/wiki/File:Flag_of_Eritrea.svg) including blue #418FDE. This is a reference rendering. See also [Flags of the World](https://www.crwflags.com/fotw/flags/er.html). Map hints use the Countries WebP without labels and only for verified country joins.

## Checks

Run the build command in vercel.json and scripts/check-dark-rounds.cjs with chromium or webkit and --flags-only for focused contrast checks. The separate private rehearsal uses local PostgreSQL, the catalog, original server functions, synthetic users and simulated HTTP authentication. Check production definitions, sign-in, guest conversion and migration verification before releasing.
