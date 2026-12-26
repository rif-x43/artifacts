# artifacts

My artifacts, mostly made with Claude, on one page: https://rif-x43.github.io/artifacts/

Plain HTML, CSS and JS, built by one Node script with no packages.

```
npm run demo    preview with sample artifacts
npm run serve   preview the real site
npm test        run the checks
npm run build   write the site to _site/
npm run check-import -- <slug>   see what an imported page loses outside Claude
```

Each artifact is a folder in `artifacts/` with a `meta.json` and a `source/` folder. The home page is
generated from those files. Every push to `main` tests, builds and deploys the site.

The design and the decisions behind it are in [docs/spec.md](docs/spec.md). The typeface is
[Mozilla Headline](shared/fonts/OFL.txt), under the SIL Open Font License.
