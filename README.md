<p align="center">
  <img src="docs/images/header.png" alt="Forever Farmed" width="100%">
</p>

<p align="center">
  <a href="https://github.com/ianmarmour/foreverfarmed/actions/workflows/ci.yml"><img src="https://github.com/ianmarmour/foreverfarmed/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/ianmarmour/foreverfarmed/actions/workflows/ci.yml"><img src="https://github.com/ianmarmour/foreverfarmed/raw/badges/coverage.svg" alt="Test coverage"></a>
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white" alt="TypeScript 5.9">
</p>

[Forever Farmed](https://foreverfarmed.com) shows what to farm in WoW Forever. It ranks every mob by the gold an hour of farming it
earns, from its full loot table and the live prices of every EU and US auction house, refreshed every hour.

- **Grinding**: more than 5,300 mobs with everything they drop, where they spawn, and what gets in the way there.
- **Items**: the price, sales, and stock of every item, and every place it comes from.
- **Dungeons** (beta): what a group earns in each dungeon, with a map of the route and its pulls.
- **Herbing and Mining** (beta): the best loop of every zone, on a map that plays it.

The region, ruleset, and faction can be switched, there are nine languages, and every view has an address to share, such as
`/grinding/mob/1837` or `/herbing/felwood`. `?beta=1` shows the beta tabs in a browser, and `?beta=0` hides them.

- [How the numbers are made](docs/calculations.md)
- [Where the data comes from](docs/data.md)
- [The design of the code](docs/design/refactor.md)
- [Rules for changes](AGENTS.md)

## Run It Locally

```bash
npm ci
```

```bash
npm run pipeline
```

That runs every step of the data refresh, which needs `BLIZZARD_CLIENT_ID` and `BLIZZARD_CLIENT_SECRET` for the auction houses.
`npm run pipeline -- nodes routes` runs only the steps it names: `loot`, `auctions`, `icons`, `tips`, `maps`, `nodes`, `dungeons`,
`dungeon-routes`, `paths`, `minimap`, and `routes`.

```bash
npm run serve
```

Then open <http://localhost:5173>. The page there follows every change to its code.

## Check a Change

| Command | What it does |
|---|---|
| `npm run lint` | checks the code against the rules that oxlint knows |
| `npm test` | runs the unit tests in `src` |
| `npm run build` | checks the types and bundles the page into `dist/site` |
| `npm run integ` | opens the page in a browser, on the test data in `tst/fixture` |
| `npm run release` | does the first three from an empty `dist` |

After a change to what the page says, `npm run integ -- --update` records its text again. `node tst/compare.ts <page before> <page after>`
compares two builds of the page by text and by pixel.

## Code

| Folder | What is in it |
|---|---|
| `src/schema` | what each data file holds, for the scripts that write it and the page that reads it |
| `src/domain` | the calculations: what a drop is worth, how long a pull, a dungeon run, or a loop takes, and what an hour of it earns |
| `src/pipeline` | the scripts that make the data, one folder for each [step](docs/data.md#pipeline) |
| `src/web/pages`, `layout` | the tabs with their boards and settings, and what is around them |
| `src/web/panels` | the panel of a mob, an item, a dungeon, or a loop |
| `src/web/dungeons/route`, `gathering/map` | the maps in the panels, which don't need React |
| `src/web/files` | the site's data files as [TanStack Query](https://tanstack.com/query) queries, and the cache they share |
| `src/web/providers` | the settings that a browser keeps, and the data that several parts of the page share |
| `src/web/components` | the parts that every tab is built from |
| `src/deploy` | deploys the site, checks it, and goes back to the version before if it doesn't work |
| `tst` | the integration tests: `views.ts` lists the views, `golden` has the text of each, and `fixture` is real data cut down by `tools/make-fixture.ts` |

## Deployment

Cloudflare serves the site from an assets-only Worker (`cloudflare.config.ts`). `.github/workflows/site.yml` deploys it after CI passes on
`main`, every hour, and on demand (Actions → Site → Run workflow):

1. `npm run state:pull` brings back what the last run saved.
2. `npm run pipeline` refreshes the data, and `npm run state:push` saves it.
3. `npx vite build` bundles the page, and the data moves in next to it.
4. `npm run deploy` deploys both and checks that visitors get the page, its script, and prices. If they don't within a minute, the version
   before is put back and the run fails.

GitHub skips many scheduled runs when it is busy, so `site.yml` ends by starting `next-refresh.yml`, which waits and starts `site.yml` again
at 19 minutes past the hour. The wait is the wait timer of the environment `hourly` (Settings → Environments → hourly → Wait timer: 50
minutes), which GitHub only has for public repositories.

`.github/workflows/ci.yml` checks every pull request and every push to `main`. It needs no secrets. `site.yml` needs these (Settings →
Secrets and variables → Actions). Without the ones from Blizzard it deploys the saved data, and without the ones from Cloudflare it doesn't deploy:

| Name | Kind | What |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | an API token made from the **Edit Cloudflare Workers** template (with your domain's zone included when you set `SITE_DOMAIN`) |
| `CLOUDFLARE_ACCOUNT_ID` | secret | the Cloudflare account to deploy to |
| `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET` | secrets | a Battle.net API client, so the workflow refreshes the data itself |
| `SITE_DOMAIN` | variable | optional: the custom domain to serve the site on, such as `foreverfarmed.com` (a zone on the same account) |

Two branches of this repository keep files between runs. Each holds a single commit, which every push replaces:

| Branch | Holds | Pushed |
|---|---|---|
| `state` | the last auction snapshot and 48h of prices and sales per house, Blizzard API lookups, and the latest auction house files the site serves | by every refresh |
| `cache` | the downloaded upstream tables, the icons, the item tooltips, the zone maps and the built loot tables | when they changed |

Sales need two snapshots, so "Sold / day" fills in from the second run on, and covers a full day after 24 hours. `REGIONS` (`us,eu` unless
it is set) picks the regions.

## License

The combined loot data is GPL-3.0 (CMaNGOS, QuestieDB). It includes player-recorded Forever loot counts by the
Forever Drop Tables contributors (https://github.com/valcheffnet/DropTables, CC BY-SA 4.0, which may be adapted
under GPLv3) and data from AllTheThings (MIT). Prices come from the Blizzard Battle.net API. This is a fan project,
not affiliated with Blizzard Entertainment.
