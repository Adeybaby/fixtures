# Fixtures

A personal fixtures and results page for a handful of teams. One static page, no build step, no ads.

## How it works

- `index.html` is the whole app. It loads fixtures, results and live scores straight from ESPN's public site API in the browser.
- `scripts/update-data.mjs` covers the sources that do not allow browser calls (Six Nations from fixturedownload.com, England women's rugby from TheSportsDB). It writes `data/extra.json`.
- `.github/workflows/update-data.yml` runs that script every 6 hours and commits the file when it changes.
- The page merges `data/extra.json` into the ESPN data and drops anything ESPN already has.

## Changing teams

Edit the `TEAMS` array at the top of the script in `index.html`. ESPN team ids can be found with:

    https://site.web.api.espn.com/apis/common/v3/search?query=TEAM+NAME&type=team

## Running locally

Open `index.html` directly for the ESPN data. To include `data/extra.json`, serve the folder over http (for example `npx http-server`).

    node scripts/update-data.mjs

## Notes

- Use `site.web.api.espn.com`, not `site.api.espn.com`. The latter is blocked by Edge on some machines.
- The ESPN API is undocumented and unofficial. Endpoints may change without notice.
- Hosting: GitHub Pages, deployed from the `main` branch root.
