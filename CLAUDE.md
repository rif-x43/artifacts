# artifacts

A public static site of the owner's artifacts: https://rif-x43.github.io/artifacts/. Plain HTML, CSS and JS with one Node
build script. No packages, backend or accounts. Decisions and their reasons are in `docs/spec.md`; update it when one changes.

## Commands
- `npm test` runs the unit tests, `npm run build` writes `_site/`
- `npm run serve` previews the real site, `npm run demo` previews sample artifacts, both on port 4173
- `npm run check-import -- <slug>` reports what an imported page loses outside Claude

## Structure
- `artifacts/<slug>/meta.json` holds public details, `artifacts/<slug>/source/` holds the page. Content is edited only there.
  Folders can nest.
- `hub/` is the home page. `shared/` is used by the site's own pages. `scripts/partials/` is their head and header.
- `_site/` and `_demo/` are generated. Never edit or commit them.
- To add or update an artifact, use the `add-artifact` skill. It never needs a change to the home page.

## Privacy
- This repo and its history are public. Never commit personal data, and never ask the owner for any. Tests use made-up people.
- Team details exist only in `<folder>.enc.json`, encrypted in the browser by `shared/vault.js`. Never decrypt, edit, move
  or regenerate those files, and never ask for a passphrase. A change to the data format must still open older files.
- Never call GitHub's API with a key, or ask for one. Test one-click save with a fake GitHub.
- Never store or log passphrases or decrypted data. The build never needs a passphrase.
- Team names, team logos and everything in `meta.json` are public.
- Tests that copy `artifacts/` must leave out `*.enc.json`.

## Workflow
- Work on a branch and open a PR. Never push to `main`. The only exception is the owner saving a team's
  encrypted data file or logo, by hand or with one-click save.
- The owner merges PRs and deletes merged branches.
- Before a PR, check phone (360px) and desktop in light and dark, and share screenshots with made-up data.

## Design
- White, black and `#FFC800`, with one grey. Dark mode is black, not grey. On light backgrounds yellow is only a fill under black
  text. In dark mode it may also colour text and icons.
- Mozilla Headline throughout. Square corners, apart from the logo and small round details.
- No gradients that look like gradients, glows, filler, custom cursors or scroll effects.
- Hovers are plain and quick. Buttons fill black or white, never yellow. Cards never fill. The circle behind a copy icon
  is the one yellow hover.
- Keep it minimal: no white and yellow outlines together, no border on logos, and rarely used settings stay folded.
- Small interactions take 150 to 250ms, theme reveals 400 to 700ms. Reduced motion makes everything instant.
- Use the variables in `shared/base.css`, not new colours. Everything works by keyboard and at 360px.
- Imported artifacts keep their own design and get only the "Back to hub" button. The assignment cover page began as one
  and now belongs to the site, so it follows this design. Its printed sheet keeps Tinos.
