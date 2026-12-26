# Spec

A public home page that lists every artifact and opens it, plus protected team pages for filling in
event forms fast. Static files only: no backend, database or accounts.

## Build
- `scripts/build.mjs` reads every `artifacts/**/meta.json`, checks it, copies `source/`, and writes the home
  page as finished HTML. Eleventy was considered (packages to maintain), and so was a JSON list loaded in the
  browser (blank until it arrives).
- `meta.json` holds `title`, `description`, `category`, `date`, `protected` and `claudeUrl`. It is public, so
  any other field stops the build.
- Artifacts can be nested. Only top-level ones are cards. Search also finds the nested ones.
- `date` can be left out. Undated artifacts come last.
- An artifact with a `claudeUrl` and no `source/` is a card that opens in Claude.
- "Back to hub" is added to the published copy, never to `source/`.
- GitHub Actions deploys every push to `main`, including team data the owner saves from the site. `main` must
  therefore accept direct uploads.

## Protection
- AES-GCM with a PBKDF2-SHA256 key, 600,000 or more iterations, and a new salt and IV on every save.
- A protected artifact's data file is named after its folder, such as `ctf.enc.json`. Beside page code and
  its logo, nothing else may be in its `source/`. A renamed download, plain data or another team's file stops the build.
- Passphrases are at least 8 characters. Encrypted files are public and stay in git history, so changing a
  passphrase does not protect copies that were already uploaded.
- Data is padded before encryption, so the file size does not give away the number of members.
- The artifact's id is sealed into the data, so one team's file does not open on another team's page.
- Team names are public. Everything about members is encrypted.
- Team pages talk to no other site except GitHub's API, and refuse to run in a frame or in a window another page opened,
  because imported artifacts share the same web address.

## Team Data
- `shared/team.js` runs every team page. A new team is a folder with a `meta.json` and a copy of a team's
  `source/index.html` with nothing changed. Its title and id come from the folder and `meta.json`, and the parent page lists it by itself.
- Each team can add and remove its own fields. The list is saved in the encrypted data, and files without one use
  the starting fields in `shared/fields.js`. Year and semester were first one field. Older data is split when it is
  opened, and saved that way with the next save. Text without a clear split stays whole under Semester.
- A team can have a public logo, `<folder>-logo.png`, shown on its card and page. The page redraws a chosen picture
  as a PNG, which drops hidden photo data, and Save sends it along with the encrypted file. Logos were first kept inside the encrypted data. One found there still
  shows after unlocking, and Edit offers to make it public.
- If the data file is missing, the page shows an empty form and asks for a passphrase twice.
- Saving encrypts in the browser and checks that the new file opens.
- One-click save then puts it straight into the repo through GitHub's API. It needs a fine-grained GitHub key that can
  only change this repo's files, pasted once per team in each browser. Only keys starting `github_pat_` are accepted,
  because older kinds reach every repo. The key is kept in local storage, encrypted with the team's passphrase, and only
  after a save with it worked. Anyone who gets the key can change the site, so it expires after a year.
- A save replaces only the version that was opened. If the team was changed elsewhere, it stops and says so.
- Without a key, Save downloads the files and links to the GitHub upload page for the folder.
- A team page reads the newest file from GitHub first, because the site takes a few minutes to follow a save. If GitHub
  does not answer, it uses the site's own copy. Previews on a computer never contact GitHub.

## Updates
- The build adds a version to the address of every script and style, so a normal refresh shows the newest site.

## Imported artifacts
- Their files are kept exactly as they were. The build adds the "Back to hub" button.
- Pages that save files through Claude get `shared/claude-outside.js`, which saves through the browser. Every other
  Claude feature answers "missing", so such pages are better linked than hosted.

## Assignment cover page
- It began as an import. It now uses the site's theme, is edited here, and no longer links to the Claude original.
- The form follows the order and the cells of the printed sheet. Only the sheet itself uses Tinos.
- White outlines in dark mode looked like an inverted page, so there the boxes are filled, the lines are faint and the
  sheet preview is a light grey. The PDF is always white.
- Numbers are typed, not added. Lines that start with a number, letter or dash get a hanging indent, and Enter continues them.
- The border can be thick or thin. Questions can be left, centred or right. A list moves as one block. The dates are centred in their cell. ID, name and
  group start near the middle line, with the same margin as the questions. Colons line up in the two bottom cells, because values
  in a column left a gap after short labels.

## Design
- White `#FFFFFF`, black `#0A0A0A`, yellow `#FFC800` and one grey. Mozilla Headline throughout, which has ink traps.
- Logo: two standing blocks with a yellow one leaning on them, all with rounded corners.
  All three jiggle on hover or tap.
- Theme: system first, then the remembered choice, set before the first paint. The cord plays a random
  circle, ink or decrypt reveal, never the same twice in a row, and each one varies every time. The old theme
  stays until the reveal passes over it. A phone that runs ink or decrypt below 20 frames
  a second twice in a row stops using that effect. Reduced motion and unsupported browsers switch at once.
- The cord is a simulated bead chain. A tap or a pull downwards works it. Pushing it up, a sideways drag or a
  pull that is too short does nothing.
- The header scrolls away and a slim one slides in when scrolling up. It hides again on the way down, so it does not take
  room while filling in a form. Always showing it was tried in a demo and took too much of a phone screen.
- The dot grid is as tall as the largest window, and nothing is sized by the changing height, so a phone's address bar
  sliding away does not lay the page out or draw the grid again.
- The site can be installed as an app from `shared/app.webmanifest`. There is no service worker, so it needs a connection.
- Every page but the home page has a link back under the header, to its parent's page or to the home page. The build adds it.
- The dot grid is on every page of the site itself, never on imported artifacts, and draws only while something moves.
- Buttons fill black on light and white on dark when hovered. Cards lift and draw a yellow line. Yellow fills mean copied,
  chosen or the main action. Growing circles were tried on every button and felt like too much.
- Titles, descriptions and dates are changed in `meta.json` on GitHub. The site has no links for it.

## Order of work
1. Design system, logo, home page, theme cord, build and deployment.
2. Encryption helper and Team Data.
3. `add-artifact` skill and `CLAUDE.md`.
