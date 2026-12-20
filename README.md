# Forever Farmed

What to farm in **WoW Forever**: every mob's **full** loot table, priced from live auction house data,
for every EU and US auction house, refreshed every hour.

Mobs are ranked by the gold an hour of farming them earns; any item opens with its price chart, sales and stock
estimates and every place it comes from. Region/ruleset/faction switching, nine languages and links you can share,
plus:

- **Every mob**: 5,300+ mobs with loot, including elites, rares, bosses, dungeons, raids, battlegrounds,
  faction NPCs and the 600 mobs that are new in Forever. Filter them by place, rank, level, or "new in Forever".
- **Full loot tables**: every item a mob can drop (gear, recipes, world drops, trade goods, quest items),
  not just a handful. Gold per 100 kills is computed over the whole table.
- **Our own Forever loot database**, rebuilt automatically from maintained sources (see below). Drop chances
  follow what players actually loot **in Forever**, and fall back on the 1.12 rate only until enough corpses are
  recorded to tell. Each mob shows how many Forever corpses its rates rest on.
- **Gold per hour**: mobs are ranked by what a kill earns times the kills you manage in an hour on that mob: health ÷
  your DPS (350 to start, about the median class at 60) + the run to the next spawn point (the typical distance between
  its 1.12 spawn points, at 7 yards a second) + 3 s to loot. That is capped by what the mob's spawns allow: spawns up at once × 3600 ÷ respawn time. A mob
  with 2 spawns can't feed you like one with 40. A rare that picks one of five spots counts once. Dungeons allow
  5 instances an hour, raids one clear per lockout. Spawn counts, respawn times and "up at once" are columns too.
- **Layering**: each layer has its own copy of the open world's spawns, so every layer hop (up to 10 an hour, a setting
  next to the pace; 10 to start, or no layering) adds a fresh set of the mob: cap = up at once × 3600 ÷ respawn +
  up at once × hops. Dungeons, raids and battlegrounds are not layered.
- **Spawn map**: a mob's details show where it spawns in Forever (QuestieDB) on its zone's map, drawn from Forever's
  own client map tiles (wago.tools) with every explored area filled in. A mob in several zones gets a tab per zone.
- **Price spike warning**: each hour every mob is also priced at its drops' usual prices (the median of the last 48
  hourly prices). A mob worth 1.5× or more than that gets a ⚠ beside its gold an hour (details on hover) and a note naming the drop, its
  price now and usually: low confidence, since the price may fall back. It is a label only; the ranking is unchanged.
- **Slow seller warning**: a mob also gets the ⚠ when half or more of its gold is drops that sell fewer than 20 a
  day, since that gold is hard to actually sell. The Confidence filters hide these mobs or show only them.
- **Skinning**: the Skinning filters add each skinnable corpse's skins to its gold per kill and per hour
  ("Count skins in the gold") or list only skinnable mobs. A skin that also drops shares one day's sales with the
  drop, so nothing is counted twice.
- **Min drop**: type a drop chance (e.g. 1) and only drops at least that likely count: a mob's gold per kill and per
  hour, its best drops and its loot table total, and each item's best source. Coin always counts. The browser loads
  every loot table once and re-prices each mob at this house's prices with the same sum the hourly job uses.
- Every source of every item (mobs, skinning, herb and mining nodes, fishing), with links between items and mobs.

Everything is TypeScript: a static page (no framework, no server code) and a few Node scripts that build its data.

## Where it runs

**Cloudflare** serves the site: `public/` deployed as an assets-only Worker named `foreverfarmed`
(`cloudflare.config.ts`) by the GitHub Actions workflow `.github/workflows/site.yml`. It runs on every push to
`main`, every hour (at :48) and on demand (Actions → Site → Run workflow):

1. `npm ci` and `npm run typecheck`;
2. `npm run state:pull` restores the data the branches below hold;
3. with the Blizzard secrets set, `npm run update` compiles the page, rebuilds the loot tables when an upstream
   source changed, reads every auction house and refreshes the icons and zone maps, then `npm run state:push`
   saves it. Without them the page is built from the saved data alone;
4. with the Cloudflare secrets set, `npx cf deploy ./public` deploys the site.

Pull requests only type-check and package the site (`cf deploy --dry-run`).

Set these in the repository (Settings → Secrets and variables → Actions):

| Name | Kind | What |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | an API token made from the **Edit Cloudflare Workers** template (with your domain's zone included when you set `SITE_DOMAIN`) |
| `CLOUDFLARE_ACCOUNT_ID` | secret | the Cloudflare account to deploy to |
| `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET` | secrets | a Battle.net API client, so the workflow refreshes the data itself |
| `SITE_DOMAIN` | variable | optional: the custom domain to serve the site on, such as `foreverfarmed.com` (a zone on the same account) |

The site is also published as a **Claude artifact** by an hourly scheduled Claude task (at :08). It restores the
branches, and when the data is under 90 minutes old (`npm run age`) it only builds the page; when the workflow has
stopped refreshing it, it runs `npm run update` and `npm run state:push` itself. Then `npm run changed` lists the
files that differ from the artifact's last publish, the task publishes just those and records them with
`node src/pipeline/changed.ts --commit`.

Between runs, three branches of this repository hold one commit each, replaced on every push:

| Branch | Holds | Pushed |
|---|---|---|
| `state` | the last auction snapshot and 48h of prices and sales per house, Blizzard API lookups, and the latest auction house files the site serves | by every refresh |
| `cache` | the downloaded upstream tables, the icons, the zone maps and the built loot tables | when they changed |
| `artifact` | which files the Claude artifact was last published with | when the artifact is published |

Sales numbers need two snapshots, so "Sold / day" fills in from the second run and covers a full day after 24
hours. `REGIONS` (default `us,eu`) picks the regions.

## Run it locally

```bash
npm ci
```

```bash
npm run update
```

```bash
npm run serve
```

Then open <http://localhost:8080>. `npm run typecheck` checks both the scripts and the page.

## Where the loot data comes from

Each source is downloaded by the build itself; nothing is copied by hand, and every one of them is maintained.

| Source | What it gives | Refreshed |
|---|---|---|
| WoW Forever's game client, newest build with hotfixes, via [wago.tools](https://wago.tools) | which items exist in Forever, names in every language, quality, vendor price, binding, icons, zones, node skill levels | daily, and on every new build |
| [Forever Drop Tables](https://github.com/valcheffnet/DropTables) (CC BY-SA 4.0, with EG Link, Everloot and Blackthornes imports) | loot players recorded in Forever: kills, corpses, every item and stack size, coin, skinning | minutes after each player share |
| [QuestieDB](https://github.com/Questie/QuestieDB) Forever data (GPL-3.0) | NPC levels, rank, spawns, faction; which NPCs and objects drop each item; NPC names in every language | on every commit |
| [AllTheThings](https://github.com/ATTWoWAddon/AllTheThings) Forever database (MIT) | Forever-only mobs, their drop lists and where they are (dungeons included); items never put in the game | on every commit |
| Blizzard Battle.net API | names of new Forever mobs and items, icons the client tables lack | as they appear |
| `source/classic.json.gz`, made once by `src/pipeline/extract-classic.ts` from [CMaNGOS classic-db](https://github.com/cmangos/classic-db) (GPL-3.0) | the full 1.12 loot table of every mob (world drops included), stack sizes, node and fishing rates; respawn timers and spawn pools (`creature`, `creature_spawn_entry`, `pool_*`, `spawn_group*`) | static |

AllTheThings' files are read as text, none of their code runs. Its `-- #if` build directives are applied the way
ATT's own parser does for its Forever build (`.contrib/src/Parser/Program.cs`), with the tags and patch from its
`forever.config`.

How they combine: a mob's table is every item any source lists for it that still exists in Forever's client. A
rate is Forever's measured rate, pulled toward the 1.12 rate while there are too few corpses to tell (the 1.12 rate
weighs as much as the corpses it would take to see 3 drops), so common items follow Forever's counts after a few
dozen corpses and rare world drops aren't written off early. When Forever's counts rule the 1.12 rate out (say 23
Pitchforks from 189 Hillsbrad Farmers against 1.12's 0.16%), the 1.12 rate only weighs 10 corpses.

To check the result against its sources:

```bash
npm run audit -- classic-db/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
```

It lists every rate on a mob with 30+ recorded corpses that the Forever counts rule out, items players saw drop
that a table leaves out, recipes at 1%+ that no Forever count backs, and (given the dump) every 1.12 rate that
doesn't match the CMaNGOS row it came from. The dump is optional.

To remake `source/classic.json.gz` (only if CMaNGOS fixes its 1.12 data):

```bash
git clone --depth 1 https://github.com/cmangos/classic-db
```

```bash
npm run classic -- classic-db/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
```

## Code

| File | What |
|---|---|
| `src/shared/types.d.ts` | the data files' types, shared by the scripts and the page |
| `src/web/app.ts` | the page (compiled to `public/app.js`) |
| `src/pipeline/build-loot.ts` | the Forever loot database: `public/data/loot/` |
| `src/pipeline/fetch-ah.ts` | every auction house: `public/data/h/`, `public/data/meta.json` |
| `src/pipeline/icons.ts` | item icons as sprite sheets: `public/data/icons/` (the artifact can't load remote images) |
| `src/pipeline/lib/sources.ts`, `lib/att.ts` | downloading and reading the upstream sources |
| `src/pipeline/state.ts`, `changed.ts` | keeping state between runs, and what to republish |
| `src/pipeline/audit.ts` | checks the loot data against its sources |

## Licence

The combined loot data is GPL-3.0 (CMaNGOS, QuestieDB). It includes player-recorded Forever loot counts by the
Forever Drop Tables contributors (https://github.com/valcheffnet/DropTables, CC BY-SA 4.0, which may be adapted
under GPLv3) and data from AllTheThings (MIT). Prices come from the Blizzard Battle.net API. This is a fan project,
not affiliated with Blizzard Entertainment.
