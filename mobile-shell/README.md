# Disco Games 2.0

The shell is static HTML, CSS and JavaScript. Serve the repository root to
test it next to the existing public files.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/mobile-shell/#profile`. The branch leaves
the existing home page, game pages, legal pages, and shared `/menu.js`
in place. See [Auth and release checks](AUTH.md) before signing in with
real credentials.

## Current scope

- Home, categories and four existing game links are available. Ultimate Season
  still has a status page as its destination.
- Google sign-in, guest linking, browser sign-out and profile
  now use the existing Supabase Auth project. Profile reads
  `profiles.username` and `profiles.country_code`.
- Rankings uses the existing Supabase RPCs for the global Career, Airport and
  Flag Quiz boards. If the response includes the signed-in user's own rank,
  it is displayed separately. Preview without a test backend shows an
  unavailable state. See [Ranking checks](RANKINGS.md).
- Profile reads personal Career, Flag Quiz and Airport progress and
  supports editing the current registered user's existing name and country.
  See [Profile checks](PROFILE.md) for permissions and deletion scope.
  The shell delegates nothing to Mumla's backend.
