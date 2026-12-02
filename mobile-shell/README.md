# Disco Games mobile shell

Run from the repository root with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory mobile-shell
```

Open http://127.0.0.1:8000/. The shell uses HTML, CSS, JavaScript, and local
vector illustrations. It requires no build step and makes no backend requests.

The bottom navigation and category links use URL fragments. The four
verified play links open the existing game websites. Ultimate Season opens
a local status page while its play link is pending verification. Logic shows an empty collection. Profile is a prototype view with no account connection.

Rankings is available to guests. Scores and the signed-in preview are
labeled Demo. Country and time filters work on local sample results and are
labeled Prototype. Mumla and Ultimate Season are disabled in the game
selector pending leaderboard support.

See the [repository inventory](../INVENTORY.md) for the sources of the four
verified game links.

The [catalog](catalog.js) defines categories, subcategories, and game tags.
Category pages show All first, then filters with playable games, followed
by upcoming filters. More opens a dropdown under the button for extra filters.
The horizontal row keeps its scroll position when a filter is selected.
Use All categories or the Categories item in the bottom navigation to
return to the category overview.

Profile previews signed-out visitors, guest accounts, and registered
accounts. The avatar, profile editing, achievements, stats and account
actions use labeled in-memory demo data. Google sign-in and live account
actions are unavailable in the local shell. Settings links to the
existing public policies and support email.
