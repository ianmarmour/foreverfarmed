# Where the Data Comes From

- [Loot Data](#loot-data): the sources, how they combine, and how to check the result.
- [Pipeline](#pipeline): what each part of the data refresh does.

## Loot Data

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

## Pipeline

| Code | What it does |
|---|---|
| `src/pipeline/wowhead.ts`, `wowhead/` | files what the wowhead tool in ianmarmour/loot-ledger read on Wowhead's WoW Forever database (`npm run wowhead -- report.json`, or a folder of reports) in `source/wowhead.json`: drops of the mobs our own sources have few kills of, and what crates hold. Run by hand, never by the hourly job |
| `src/pipeline/dungeons/` | the `dungeons` step, which writes the Dungeons tab's data: `public/data/dungeons.json` (each dungeon's mobs, and its lootable objects from the 1.12 tables), `dungeon-times.json` (how long groups on record take), and `reals.json` (what an Undermine Real buys) |
| `src/pipeline/dungeon-routes/` | each dungeon's boss run: `public/data/dungeon-runs.json` (what it kills, opens and walks) and, for the dungeons with a map, `public/data/dungeon-maps/` (the way and its pulls, the map picture, and the floors for the 3D view), all from the client's own files. A dungeon is worked out again only when its mobs, quests or client files change, for up to 8 minutes a job (`DUNGEON_MINUTES`); `DUNGEONS=a,b` does only those |
| `src/pipeline/loot/` | the `loot` step, our own Forever loot database: `public/data/loot/`. `pools/rates.ts` estimates how often a mob gives an item, `pools/recordings.ts` adds up what players recorded, `places.ts` and `instances.ts` find where each mob lives, and `items/item-sources.ts` lists where each item comes from. A short list of facts that players report (`REPORTED_SPAWNS` in `mobs.ts`: how many of a mob there are and its respawn) corrects mobs no source covers, such as one that walks about and so shows up at several NorgannonDB positions |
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
