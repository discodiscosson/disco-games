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
- Google sign-in, guest linking, browser sign-out and read-only profile
  now use the existing Supabase Auth project. Profile reads
  `profiles.username` and `profiles.country_code`.
- Rankings still show labeled sample scores and prototype filters. Real
  rankings, play statistics, and editing or deleting a profile remain
  separate launch work. The shell delegates nothing to Mumla's backend.
