# How the Numbers Are Made

What the site counts, and the rules behind each number.

- [What a Drop Is Worth](#what-a-drop-is-worth)
- [Drop Chances](#drop-chances)
- [Gold per Hour](#gold-per-hour)
- [Other Mobs in the Way](#other-mobs-in-the-way)
- [Dungeons](#dungeons)
- [Rares and Bosses](#rares-and-bosses)
- [Spawn Map](#spawn-map)
- [Price Spike Warning](#price-spike-warning)
- [Slow Seller Warning](#slow-seller-warning)
- [Skinning](#skinning)
- [Minimum Drop Percent](#minimum-drop-percent)

## What a Drop Is Worth

What units really sold for on your auction house after its 5% cut (never above
today's price), for as many as sell there in a day; the vendor price for the rest, and for every unit when the
vendor pays more than the auction house. Grey items always count at the vendor price.

## Drop Chances

Our own Forever loot database, rebuilt automatically from [maintained sources](data.md#loot-data). Drop chances
follow what players actually loot **in Forever**, and fall back on the 1.12 rate only until enough corpses are
recorded to tell. Each mob shows how many Forever corpses its rates rest on.

## Gold per Hour

Mobs are ranked by what a kill earns times the kills you manage in an hour on that mob: health ÷
your DPS (350 to start, about the median class at 60) + the run to the next spawn point (the typical distance between
its 1.12 spawn points: walked at 7 yards a second, or ridden when mounting up first is quicker, by the Travel setting:
3 s to summon a mount, 1.5 s into travel form, so close spawns are walked) + 3 s to loot. That is capped by what the mob's spawns allow: spawns up at once × 3600 ÷ respawn time. A mob
with 2 spawns can't feed you like one with 40. A rare that picks one of five spots counts once. Dungeons allow
5 instances an hour, raids one clear per lockout. Spawn counts, respawn times and "up at once" are columns too.

## Other Mobs in the Way

Farming a mob, you fight it at its spawn points, and the mobs
that attack a level 60 (level 48 and up) within their aggro radius of a spawn point come too (`public/data/fights.json`,
from the `nodes` step). You kill a pull one mob at a time at your DPS, the most dangerous first, and each hits you until
it's dead (its 1.12 melee damage a second; Forever's new mobs the typical one for their level and rank). A pull that
would do more damage than your Character Health setting (5,000 to start) overwhelms you: that spawn point is skipped
for the mob's safer ones, so it has fewer spawns to farm, further apart. The check never takes away a mob's gold per hour:
with no safer spawn point they all count, and a mob that hits hard by itself counts as it is. At the
rest, every mob that comes, elites included, is fought (its health at your DPS, 3 s to loot) and
looted: its time always comes off the mob's kills an hour, and its loot (at this house) is counted but never lifts a
mob's gold per hour above what it would earn with nothing else there. They respawn in about 5 minutes, so circling
back to a spawn point sooner meets only some of them. Melee only: casters' spells aren't counted.

Only mobs that stand there by themselves come. The add-ons also have places for mobs that a player or a quest summons,
such as Silithus' templars and Prince Skaldrenox, or that come with an event. A mob is taken to be summoned when the 1.12
game knows it without a spawn, QuestieDB has no place for it, and NorgannonDB has no respawn for it. Rares never count as
summoned. The paths of herb and ore loops leave these mobs out too, and the Grinding board shows them only with the Event
NPC filter.

## Dungeons

Dungeons (beta, its own tab; Forever's new raids Hyjal Summit and Barrow Deeps aren't in it: `?beta=1`): each dungeon as a farm for a group of five, as a **Boss Run** (to start: the quickest way through the bosses) or a **Full Clear**: every mob and boss killed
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

A boss run's route is worked out over the dungeon's real floors (`dungeon-routes/route/route.ts`), the way groups clear one, not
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
floors, or to the places a written guide puts each mob in (`dungeons/places/pinned-places.ts`); locked doors and ways nobody takes are shut
(`CLOSED_DOORS` in `dungeon-routes/known-places.ts`). In The Shaper's Terrace, Alcaz Prison, The Drowned City, Krol'dok Stronghold and Blackmaw
Hold the bosses stand where two written guides describe them, on the landmarks of the client's own map
(`dungeons/places/guided-places.ts`); their trash has no known spots, so it isn't drawn, only counted. A run's gold is shown by where it comes from:
trash and boss items, coin (each mob's, split evenly), chests and crates, ground loot and gathering. The table's
Bosses, Trash, Coin and Chests & Ground columns add up to its Gold / Run. The Grinding
tab's overwhelm check is for the open world only: dungeon and raid mobs are fought in a group.

## Rares and Bosses

Rares and bosses count once at a time, whichever spawn point they use. One 1.12 has no timer for is counted at
12.5 hours, the median of the open-world rares it does have (other mobs: 5 minutes).

## Spawn Map

A mob's details show where it spawns in Forever (QuestieDB) on its zone's map, drawn from Forever's
own client map tiles (wago.tools) with every explored area filled in. A mob in several zones gets a tab per zone.

## Price Spike Warning

Each hour every mob is also priced at its drops' usual prices (the median of the last 48
hourly prices). A mob worth 1.5× or more than that gets a ⚠ beside its gold an hour (details on hover) and a note naming the drop, its
price now and usually: low confidence, since the price may fall back. It is a label only; the ranking is unchanged.

## Slow Seller Warning

A mob also gets the ⚠ when half or more of its gold is drops that sell fewer than 20 a
day, since that gold is hard to actually sell. These are Low in the Confidence filter, off by default.

## Skinning

The Skinning filters add each skinnable corpse's skins to its gold per kill and per hour
(Include › Skinning). A skin that also drops shares one day's sales with the
drop, so nothing is counted twice.

## Minimum Drop Percent

Minimum Drop Percent (under Settings): type a minimum drop chance (e.g. 1) and only drops at least that likely count: a mob's gold per kill and per
hour, its top drops and its loot table total. Raw gold (the money a mob drops) always counts. The browser loads
every loot table once and re-prices each mob at this house's prices with the same sum the hourly job uses.
