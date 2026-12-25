# Forever Farmed

What to farm in **WoW Forever**: every mob's **full** loot table, priced from live auction house data,
for every EU and US auction house, refreshed every hour.

Mobs are ranked by the gold an hour of farming them earns; any item opens with its price chart, sales and stock
estimates and every place it comes from. Region/ruleset/faction switching, nine languages and links you can share
(`/grinding`, `/grinding/mob/1837`, `/grinding/item/2589`, `/herbing/felwood`, `/herbing/item/8846`, `/mining`; the browser remembers the auction house).
The Dungeons, Herbing and Mining tabs are in beta: `?beta=1` shows them in that browser, `?beta=0` hides them, and everyone
else gets Grinding. Plus:

- **Every mob**: 5,300+ mobs with loot, including elites, rares, bosses, dungeons, raids, battlegrounds,
  faction NPCs and the 600 mobs that are new in Forever. Filter them by place, rank, level, or "new in Forever".
- **Full loot tables**: every item a mob can drop (gear, recipes, world drops, trade goods, quest items),
  not just a handful. Gold per 100 kills is computed over the whole table.
- **What a drop is worth**: what units really sold for on your auction house after its 5% cut (never above
  today's price), for as many as sell there in a day; the vendor price for the rest, and for every unit when the
  vendor pays more than the auction house. Grey items always count at the vendor price.
- **Our own Forever loot database**, rebuilt automatically from maintained sources (see below). Drop chances
  follow what players actually loot **in Forever**, and fall back on the 1.12 rate only until enough corpses are
  recorded to tell. Each mob shows how many Forever corpses its rates rest on.
- **Gold per hour**: mobs are ranked by what a kill earns times the kills you manage in an hour on that mob: health ÷
  your DPS (350 to start, about the median class at 60) + the run to the next spawn point (the typical distance between
  its 1.12 spawn points: walked at 7 yards a second, or ridden when mounting up first is quicker, by the Travel setting:
  3 s to summon a mount, 1.5 s into travel form, so close spawns are walked) + 3 s to loot. That is capped by what the mob's spawns allow: spawns up at once × 3600 ÷ respawn time. A mob
  with 2 spawns can't feed you like one with 40. A rare that picks one of five spots counts once. Dungeons allow
  5 instances an hour, raids one clear per lockout. Spawn counts, respawn times and "up at once" are columns too.
- **Other mobs in the way, and pulls you can't take**: farming a mob, you fight it at its spawn points, and the mobs
  that attack a level 60 (level 48 and up) within their aggro radius of a spawn point come too (`public/data/fights.json`,
  from the `nodes` step). You kill a pull one mob at a time at your DPS, the most dangerous first, and each hits you until
  it's dead (its 1.12 melee damage a second; Forever's new mobs the typical one for their level and rank). A pull that
  would do more damage than your Character Health setting (5,000 to start) overwhelms you: that spawn point is skipped
  for the mob's safer ones, so it has fewer spawns to farm, further apart. The check never takes away a mob's gold per hour:
  with no safer spawn point they all count, and a mob that hits hard by itself counts as it is (its panel says so). At the
  rest, every mob that comes, elites included, is fought (its health at your DPS, 3 s to loot) and
  looted: its time always comes off the mob's kills an hour, and its loot (at this house) is counted but never lifts a
  mob's gold per hour above what it would earn with nothing else there. They respawn in about 5 minutes, so circling
  back to a spawn point sooner meets only some of them. Melee only: casters' spells aren't counted.
- **Dungeons** (beta, its own tab; Forever's new raids Hyjal Summit and Barrow Deeps aren't in it: `?beta=1`): each dungeon as a farm for a group of five, as a **Boss Run** (to start: the quickest way through the bosses) or a **Full Clear**: every mob and boss killed
  (their loot priced at your house, as in Grinding), every chest and crate and the loot lying on the ground (plans,
  books, parcels), and optionally the herb and ore nodes inside (`public/data/dungeons.json`, from the `dungeons` step:
  the 1.12 tables' lootable objects on each dungeon's map, pooled spawns counted in part). Every drop is rolled with
  everyone on greed (common items round robin, coin split), so your share is a fifth of the run; bind-on-pickup items
  count at the vendor. A run's time: fighting (each mob's health ÷ the Group DPS setting, 1,200 to start: about three
  damage dealers at 350 and a tank), walking from pack to pack (1.12's spawn positions inside: mobs within 15 yards of
  each other are one pack, and the group walks to the nearest pack left, on foot, the straight lines stretched by 30% for
  corridors and stairs, or a boss run's real way; Forever's new dungeons, with no positions, 25 yards a pack of three), looting (1 s a corpse:
  five loot at once), rolling (2 s a greed roll on each uncommon or better drop, mostly while the next pull goes on), drinking (15 s for each minute of fighting) and 3 s a
  chest, ground loot or node. Real groups take 1 to 6 times that (they wait, mark, buff, die and, at lower levels, hit
  less hard), so all of it is stretched until a boss run at 1,200 DPS takes as long as groups on record: the quicker
  quarter of the full runs MetaBot's players logged (20 or more a dungeon, read again once a week by `dungeons/run-times.ts`), or, for
  wings MetaBot has only together, the middle of the runs on video that wowforever.vi.ki timed. At most 5 instances an hour. Each dungeon's panel shows where the gold comes from, its boss value (your share a kill, and the best
  drop with your chance of it a run: its drop chance ÷ 5), its boss pool and trash pool (every drop of its bosses, and of its trash, combined: how many a run, how many sell a day, and your gold an hour from it, like a mob's loot table) and its chests. Bosses are
  AllTheThings' encounters, rares and one-off elites. A rare or summoned boss counts for as many runs as have it: how
  often players record it next to the dungeon's regular bosses (Dathrohan turns into Balnazzar, so only one of them
  leaves a corpse). Forever's new dungeons have no 1.12 spawns, health or chests: their level is AllTheThings', a mob's
  health is typical for that level, and how many a run has comes from its recorded kills next to the bosses', times how
  much less fully trash is recorded than bosses (about 6 times, measured on 1.12's dungeons, where it ranges from 2.5 to
  19), so their figures are rough. Mobs with no known place go in the instance the same players recorded.
  These levels, health and counts are written into the mobs' own rows too (`mobs.json`), so a mob's details and Grinding
  use the same ones; an estimated level shows as "~48". Several dungeons are
  more than one run, each its own row: Dire Maul East, North and West; Stratholme Live (Main Gate) and Undead (Service
  Entrance); Scarlet Monastery's Graveyard, Library, Armory and Cathedral; Lower and Upper Blackrock Spire (Upper for ten
  players, who deal twice the Group DPS and split the loot ten ways). AllTheThings files each run's creatures; 1.12's
  spawns inside chain into areas (within 40 yards), each area takes the run most of its filed mobs belong to (one with
  none, the nearest area's), and chests and nodes go with the nearest spawns. A spawn point that can be one of several
  mobs counts as that share of each.

  A boss run's route is worked out over the dungeon's real floors (`dungeon-routes/route.ts`), the way groups clear one, not
  for gold: from the entrance to each boss there every run that groups kill (recorded at least half as often as the
  dungeon's most killed ones), in the client's own order of fights unless another saves over 15 seconds, and to the last
  one. It counts walking (7 yards a second) and the whole fight with every pack that would notice the group: in sight of a
  mob at 18 yards (a yard more or less for each level between them, 5 at least) and 4 more, as five players don't walk in
  one line. A patrol notices from anywhere on its path (CMaNGOS' waypoints). A pack that can be walked around is left, unless
  it stands within 30 yards of the way and players loot that kind often enough to show that runs pull it, or within 20 and
  nothing in it is elite. A group steps off ledges of up to 6 yards, but doesn't jump down to another storey unless there's
  no other way to a boss. Between
  stops the way keeps to the middle of corridors and up to 10 yards off a big room's walls, past the same packs. Other
  bosses and quest stops (AllTheThings' quests inside, for a mob or object with up to three spots) are taken along when
  they add up to half a minute. Ground walked a second time counts double, so the way doubles back only when that's much
  shorter, and both ways are then drawn as one line. What opens a boss's door is killed first, such as Sunken
  Temple's balcony trolls (`GATES`), and a boss that only shows up once another is dead comes after it (`EARLIER_BOSSES`).
  The panel shows it on the game's own map of the inside, from above or in 3D, like Mythic Dungeon Tools: numbered
  pulls, each with its mobs, gold and time, skipped packs in gray, and the run played back. Where a run passes over or
  under itself its map is cut into parts, each with a picture of its own rooms only. Chests and nodes count when
  within 25 yards of the way. Forever's new dungeons have no recorded positions, so what
  their boss run kills is what players record killing there, and their maps are made another way. Hall of
  Thanes, Ruins of Lordaeron, City of Dalaran and Excavation Site: Wetlands have one from Wowhead's map pins of what was
  looted there, each mob at as many spots as a run has of it, once the frame of Wowhead's picture was fitted to the client's
  floors, or to the places a written guide puts each mob in (`dungeons/pinned-places.ts`); locked doors and ways nobody takes are shut
  (`CLOSED_DOORS` in `dungeon-routes/known-places.ts`). In The Shaper's Terrace, Alcaz Prison, The Drowned City, Krol'dok Stronghold and Blackmaw
  Hold the bosses stand where two written guides describe them, on the landmarks of the client's own map
  (`dungeons/guided-places.ts`); their trash has no known spots, so it isn't drawn, only counted. A run's gold is shown by where it comes from:
  trash and boss items, coin (each mob's, split evenly), chests and crates, ground loot and gathering. The table's
  Bosses, Trash, Coin and Chests & Ground columns add up to its Gold / Run. The Grinding
  tab's overwhelm check is for the open world only: dungeon and raid mobs are fought in a group.
- **Rares and bosses** count once at a time, whichever spawn point they use. One 1.12 has no timer for is counted at
  12.5 hours, the median of the open-world rares it does have (other mobs: 5 minutes).
- **Spawn map**: a mob's details show where it spawns in Forever (QuestieDB) on its zone's map, drawn from Forever's
  own client map tiles (wago.tools) with every explored area filled in. A mob in several zones gets a tab per zone.
- **Price spike warning**: each hour every mob is also priced at its drops' usual prices (the median of the last 48
  hourly prices). A mob worth 1.5× or more than that gets a ⚠ beside its gold an hour (details on hover) and a note naming the drop, its
  price now and usually: low confidence, since the price may fall back. It is a label only; the ranking is unchanged.
- **Slow seller warning**: a mob also gets the ⚠ when half or more of its gold is drops that sell fewer than 20 a
  day, since that gold is hard to actually sell. These are Low in the Confidence filter, off by default.
- **Skinning**: the Skinning filters add each skinnable corpse's skins to its gold per kill and per hour
  (Include › Skinning). A skin that also drops shares one day's sales with the
  drop, so nothing is counted twice.
- **Minimum Drop Percent** (under Settings): type a minimum drop chance (e.g. 1) and only drops at least that likely count: a mob's gold per kill and per
  hour, its top drops and its loot table total. Raw gold (the money a mob drops) always counts. The browser loads
  every loot table once and re-prices each mob at this house's prices with the same sum the hourly job uses.
- Every source of every item (mobs, skinning, herb and mining nodes, fishing), with links between items and mobs.

Everything is TypeScript: a static React page (no server code) and a few Node scripts that build its data.

## Where it runs

**Cloudflare** serves the site: `dist/site` deployed as an assets-only Worker named `foreverfarmed`
(`cloudflare.config.ts`) by the GitHub Actions workflow `.github/workflows/site.yml`. It runs after CI passes on
`main`, every hour (at :48) and on demand (Actions → Site → Run workflow):

1. `npm ci`;
2. `npm run state:pull` restores the data the branches below hold;
3. with the Blizzard secrets set, `npm run pipeline` rebuilds the loot tables when an upstream source changed, reads every auction house, refreshes the icons, item tooltips and zone maps, the herb and ore nodes, the paths between herbs, the minimap tiles and the herb loops, then `npm run state:push`
   saves it. Without them the site gets the saved data alone;
4. `npx vite build` bundles the page into `dist/site`, and the data moves in next to it;
5. with the Cloudflare secrets set, `npm run deploy -- ./dist/site` deploys the site and checks that visitors get it: the page, its
   script, and prices. If they don't within a minute, the version before is put back and the run fails.

`.github/workflows/ci.yml` checks every pull request and every push to `main`: lint, unit tests, the build, a trial
packaging of the site (`cf deploy --dry-run`), and the text of 40 views against `tst/golden`. It needs no secrets.

Set these in the repository (Settings → Secrets and variables → Actions):

| Name | Kind | What |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | an API token made from the **Edit Cloudflare Workers** template (with your domain's zone included when you set `SITE_DOMAIN`) |
| `CLOUDFLARE_ACCOUNT_ID` | secret | the Cloudflare account to deploy to |
| `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET` | secrets | a Battle.net API client, so the workflow refreshes the data itself |
| `SITE_DOMAIN` | variable | optional: the custom domain to serve the site on, such as `foreverfarmed.com` (a zone on the same account) |

Between runs, two branches of this repository hold one commit each, replaced on every push:

| Branch | Holds | Pushed |
|---|---|---|
| `state` | the last auction snapshot and 48h of prices and sales per house, Blizzard API lookups, and the latest auction house files the site serves | by every refresh |
| `cache` | the downloaded upstream tables, the icons, the item tooltips, the zone maps and the built loot tables | when they changed |

Sales numbers need two snapshots, so "Sold / day" fills in from the second run and covers a full day after 24
hours. `REGIONS` (default `us,eu`) picks the regions.

## Run it locally

```bash
npm ci
```

```bash
npm run pipeline
```

That runs every step of the data refresh. `npm run pipeline -- nodes routes` runs only the steps it
names: `loot`, `auctions`, `icons`, `tips`, `maps`, `nodes`, `dungeons`, `dungeon-routes`, `paths`, `minimap`, and `routes`.

```bash
npm run serve
```

Then open <http://localhost:5173>. The page there follows every change to its code. `npm run lint`, `npm test`, `npm run build` and `npm run integ` check a
change. After a change to what the pages say, `npm run integ -- --update` records their text again, and
`node tst/compare.ts <page before> <page after>` compares two builds of the page by text and by pixel.

## Where the loot data comes from

Each source is downloaded by the build itself; nothing is copied by hand, and every one of them is maintained.

| Source | What it gives | Refreshed |
|---|---|---|
| WoW Forever's game client, newest build with hotfixes, via [wago.tools](https://wago.tools) | which items exist in Forever, names in every language, quality, vendor price, binding, icons, zones, node skill levels | daily, and on every new build |
| [Forever Drop Tables](https://github.com/valcheffnet/DropTables) (CC BY-SA 4.0, with EG Link, Everloot and Blackthornes imports) | loot players recorded in Forever: kills, corpses, every item and stack size, coin, skinning | minutes after each player share |
| [EG Link](https://github.com/JIVESCORP/eg-link-output-wowf) (data from [Efficient Games](https://efficient.games), CC BY 4.0) | herbs a pick on each build of the live game | daily |
| [QuestieDB](https://github.com/Questie/QuestieDB) Forever data (GPL-3.0) | NPC levels, rank, spawns, faction; which NPCs and objects drop each item; NPC names in every language | on every commit |
| [AllTheThings](https://github.com/ATTWoWAddon/AllTheThings) Forever database (MIT) | Forever-only mobs, their drop lists and where they are (dungeons included); items never put in the game | on every commit |
| Blizzard Battle.net API | names of new Forever mobs and items | as they appear |
| `source/classic.json.gz`, made once by `src/pipeline/classic.ts` from [CMaNGOS classic-db](https://github.com/cmangos/classic-db) (GPL-3.0) | the full 1.12 loot table of every mob (world drops included), stack sizes, node and fishing rates; respawn timers and spawn pools (`creature`, `creature_spawn_entry`, `pool_*`, `spawn_group*`) | static |

AllTheThings' files are read as text, none of their code runs. Its `-- #if` build directives are applied the way
ATT's own parser does for its Forever build (`.contrib/src/Parser/Program.cs`), with the tags and patch from its
`forever.config`.

How they combine: a mob's table is every item any source lists for it that still exists in Forever's client. A
rate is Forever's measured rate, pulled toward the 1.12 rate while there are too few corpses to tell (the 1.12 rate
weighs as much as the corpses it would take to see 3 drops), so common items follow Forever's counts after a few
dozen corpses and rare world drops aren't written off early. When Forever's counts rule the 1.12 rate out (say 23
Pitchforks from 189 Hillsbrad Farmers against 1.12's 0.16%), the 1.12 rate only weighs 10 corpses.
An item 1.12 doesn't give the mob leans on its usual Forever rate instead, worth the corpses it would take to see one
drop: an epic seen once on 300 corpses isn't a 0.3% drop.

The corpses are our recorders' and, for about 3,800 mobs, Wowhead's too (thousands each; where both have plenty they
agree: over 315 items the middle one is within 1%). Wowhead's don't count for three kinds of item: quest items, which
only players on the quest see; E'ko, which only players carrying the Cache of Mau'ari get; and leather, since Wowhead
files skins taken off the corpse under drops.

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
| `tst/` | the integration tests: `views.ts` lists the views, `fixture/` is real data cut down by `tools/make-fixture.ts`, `golden/` is the text each view shows |
| `src/schema/` | what each data file holds, for the scripts that write it and the page that reads it |
| `src/domain/` | the calculations: what a drop is worth, how long a pull, a dungeon run, or a loop takes, and what an hour of it earns |
| `src/web/pages/`, `layout/` | the tabs with their boards and settings, and what is around them |
| `src/web/panels/` | the panel of a mob, an item, a dungeon, or a loop |
| `src/web/dungeons/route/`, `gathering/map/` | the maps in the panels, which don't need React |
| `src/web/providers/` | the settings that a browser keeps, and the data that several parts of the page share |
| `src/web/components/` | the parts that every tab is built from |
| `src/pipeline/wowhead.ts`, `wowhead/` | files what the wowhead tool in ianmarmour/loot-ledger read on Wowhead's WoW Forever database (`npm run wowhead -- report.json`, or a folder of reports) in `source/wowhead.json`: drops of the mobs our own sources have few kills of, and what crates hold. Run by hand, never by the hourly job |
| `src/pipeline/dungeons/` | the `dungeons` step, which writes the Dungeons tab's data: `public/data/dungeons.json` (each dungeon's mobs, and its lootable objects from the 1.12 tables), `dungeon-times.json` (how long groups on record take), and `reals.json` (what an Undermine Real buys) |
| `src/pipeline/dungeon-routes/` | each dungeon's boss run: `public/data/dungeon-runs.json` (what it kills, opens and walks) and, for the dungeons with a map, `public/data/dungeon-maps/` (the way and its pulls, the map picture, and the floors for the 3D view), all from the client's own files. A dungeon is worked out again only when its mobs, quests or client files change, for up to 8 minutes a job (`DUNGEON_MINUTES`); `DUNGEONS=a,b` does only those |
| `src/pipeline/loot/` | the `loot` step, our own Forever loot database: `public/data/loot/`. `rates.ts` estimates how often a mob gives an item, `recordings.ts` adds up what players recorded, `places.ts` and `instances.ts` find where each mob lives, and `items.ts` lists where each item comes from. A short list of facts that players report (`REPORTED_SPAWNS` in `mobs.ts`: how many of a mob there are and its respawn) corrects mobs no source covers, such as one that walks about and so shows up at several NorgannonDB positions |
| `src/deploy/` | deploys the site, checks it, and goes back to the version before if it doesn't work |
| `src/pipeline/run.ts`, `step.ts` | runs the steps of the data refresh in order |
| `src/pipeline/auctions/` | every auction house: `public/data/h/`, `public/data/meta.json`. `snapshot.ts` finds prices and what sold between two snapshots, `history.ts` keeps two days of both, and `warnings.ts` finds mobs whose gold rests on one unusual drop |
| `src/pipeline/pictures/icons.ts` | item pictures as sheets: `public/data/icons/` (one request for a sheet in place of one for each picture) |
| `src/pipeline/tooltips/` | the `tips` step: every item's in-game tooltip in each language (slot, damage, armor, stats, effects), worked out from the client's tables as the game does it |
| `src/pipeline/pictures/maps.ts`, `map-tables.ts`, `map-plan.ts` | the zone maps, drawn from the client's tiles: `public/data/maps/`. The tables that say which tiles make up a map are downloaded again for each new build |
| `src/pipeline/paths/` | travel between herb sites over the real terrain: `public/data/paths/<zone>.json`, and between ore sites: `<zone>.ore.json`. Terrain is read from Forever's own client files (heights every 4 yards, holes, water). Ore paths also go into caves and mines (`model-floors.ts`): the models placed in the world (their files from the client too) give floors under and over the ground, entered only through cave mouths (holes in the ground), and a vein with a known height (from its 1.12 spawn) is gathered from the floor at that height. Paths ride ground up to 45°, swim deep water more slowly, never climb back up a drop, take a cliff drop only within the allowed fall damage (none, half or 90% of health; 1.12 fall damage: none under 14.6 yards, then 1.8% of health a yard; deep water is a safe landing), and prefer comfortable ground over steep slopes and ledges. They also keep clear of mobs that attack a level-60 gatherer (`state/terrain/hostile.json`, from the `nodes` step: QuestieDB's spawns, NorgannonDB's where QuestieDB has none; hostile by the client's FactionTemplate, or, for the new zones' mobs it has no template for, any not friendly to either side; level 48 and up, as lower ones are gray). Riding through a mob's aggro radius (20 yards at level 60, a yard less a level below) costs a fight: it chases, dazes and dismounts you, so it's killed (its health at 350 DPS) and you remount (3 s); a mob that would kill the gatherer is kept well clear of. The cost is spread over the circle, so a path goes around a camp when that's quicker; each site also lists what the mobs in reach of where you stand to gather take to fight (their health, and whether they would win). A zone is redone only when a file it reads changes (its terrain tiles; for ore also the placed models near its sites, compared by content, so a new client build that leaves them alone changes nothing: after one, the files are fetched again once and checked), or its sites or the mobs near them change; a run works zones out for at most 12 minutes and leaves the rest for the next run (the hourly job has a time limit) |
| `src/pipeline/loops/` | herb and mining loops worked out ahead of time: `public/data/routes/` and `public/data/routes/ore/`. For every zone and every combination of the tab's settings (layering off or on, travel, fall damage, skill steps: herbalism 150/200/225/250/275/300, mining 65/125/175/230/245/275/300), the closed loop earning the most an hour at reference prices (the median over every auction house). A loop is a line past the zone's clusters, not a ride to every spot: the minimap shows a node within 100 yd (GatherMate2's tracking distance), so spots in sight of the line are only ridden to when a node is up there, at what it takes to turn off for it over the terrain; a node worth less than its time is left. Lines start past the richest clusters of the whole zone and of areas around its best spots, then stops are left out and put in while that earns more. A node costs 2 s a gather (Forever's Herb Gathering and Mining casts; a vein takes several swings, each with its own loot, as many as its 1.12 node allows) and 3 s to remount, plus the mobs in reach of a site when a node is up there (their health at 350 DPS; a site where they would win is skipped); legs add the seconds their paths lose to mobs. What an hour finds is worked out in `src/domain/loop.ts`: a pool keeps a few nodes up over many spots, and a picked one comes back a respawn later at any spot of its pool, in sight of the loop or not, so a loop that sees little of a pool soon runs dry (nobody else is picking; checked against rolling the pools out node by node in ten zones, with swaps and without: 12% high at worst, mostly within 5%). A layer swap starts over with every pool full, and goes through while you ride. Loops are worked out with no swaps and with 10 an hour; the page works out an hour of both at its own Layer Swaps and Character DPS (shared with Grinding) and shows the better one, priced at its own house, with the tab's settings: a glove enchant (+2 or +5 skill, which picks a higher skill step, or for herbs Lotus Claw: Death Lotus from 7% of herb gathers in Mount Hyjal, as Wowhead recorded for Demonsage) and the Bountiful Harvest Legacy perk (each rank makes Scarce materials such as Stranglevine 20% likelier: Forever's spell says 100% at five ranks). Redone when the sites, the paths, or the rules (`LOOP_RULES` in `saved-loops.ts`) change, and weekly for prices; at most 12 minutes a run, as for paths |
| `src/pipeline/client/` | reads the game client's own files: the tiles, ground, and water of a map, and the models of its buildings and caves. Each file is downloaded once for each version of the game, into `state/client/` |
| `src/pipeline/pictures/minimap.ts` | the pictures of the game's minimap: `public/data/minimap/`, blended into the route map when zoomed in |
| `src/pipeline/loot/npcs.ts` | QuestieDB's Forever NPC spawns, filled in from [NorgannonDB](https://github.com/zmarotrix/NorgannonDB) (QuestieDB plus its players' in-game recordings, GPL-3.0) for NPCs QuestieDB has none for, such as every mob of Forever's new zones; its respawn timers fill in where 1.12 has none. A mob with no known level gets no gold per hour (no health to time a kill by) |
| `src/pipeline/nodes/` | herb and ore nodes for gathering routes: `public/data/nodes.json`. Spots from QuestieDB Forever, and from GatherMate2_Data (its Forever node positions, from Wowhead's map pins) in zones QuestieDB has none for yet: Mount Hyjal, Riverglades, Shen'dralas, Zephras Isle. Every herb has a range and the chance of each amount. A pick used to give 1 to 3, each as likely; since the hotfix of December 17, 2026 it's that roll made twice: 2 (11%), 3 (22%), 4 (33%), 5 (22%) or 6 (11%), 4 on average, on Demonsage and Marefoil too. That's from [EG Link](https://github.com/JIVESCORP/eg-link-output-wowf)'s players' picks (2.0 herbs a pick on the builds before, 463 picks; 4.0 since, 140), and the number of rolls follows the newest builds' average by itself. What comes with a herb or an ore, and how often, is from Wowhead's recorded gathers of each node (`source/wowhead.json`, `yields.ts`): stones, gems, Swiftthistle, and one scarce find a tier (Frilled Lichen, Rosecap, Stranglevine: 6 to 13% of picks; Pyrite, Bauxite, Pitchblende: 2 to 4% of swings), always one. Forever's Small Thorium Veins give no Arcane Crystals. The high-level herbs have a 2% chance of a Black Lotus. There, nodes seen on each other's spots too often for chance are one set of spots growing either, mixed by how often each is seen (Mount Hyjal: Demonsage 31%, Mountain Silversage 69%; Heavy Thorium 23%, Rich Thorium 77%). Forever-only nodes have no 1.12 data: Marefoil's spots are Wowhead's map pins; Heavy Thorium Vein's skill (300) and swings are estimates from the nearest 1.12 nodes; the share up at once, which pool each spot is in (spots with none in 1.12 are split into neighborhoods the size of a typical pool), respawns, gathers per node and each spot's height from the 1.12 data; skill from the client; 1.12's node loot only for the few veins nobody recorded (obsidian, Hakkari Thorium) |
| `src/pipeline/sources/` | one reader for each upstream source, with a copy of every download in `state/src` that is replaced only when it changed |
| `src/pipeline/state.ts`, `branches/` | keeps files between runs in the `state` and `cache` branches |
| `src/pipeline/classic.ts`, `classic/` | makes `source/classic.json.gz` from the 1.12 database: `dump.ts` reads the SQL file, `tables.ts` lists the tables, and `world.ts` puts the facts together |
| `src/pipeline/audit.ts`, `audit/` | checks the loot data against its sources |

## Licence

The combined loot data is GPL-3.0 (CMaNGOS, QuestieDB). It includes player-recorded Forever loot counts by the
Forever Drop Tables contributors (https://github.com/valcheffnet/DropTables, CC BY-SA 4.0, which may be adapted
under GPLv3) and data from AllTheThings (MIT). Prices come from the Blizzard Battle.net API. This is a fan project,
not affiliated with Blizzard Entertainment.
