// What the game's data doesn't say about the dungeons: where their entrances are, which doors stay closed, where scripts bring
// their bosses, and what has to die first. It comes from the entrances, scripts, and summoning tables of CMaNGOS, and for the
// new dungeons from written guides.

/** A place in world yards. */
type Point = readonly [x: number, y: number, z: number];

/** A door that stays closed, and how many yards around it are closed. */
interface KnownDoor {
  readonly at: Point;
  readonly yards: number;
}

/** What has to be dead before a boss can be fought. */
interface KnownGate {
  readonly dungeon: string;
  readonly bossId: number;
  readonly mobIds: readonly number[];
  /** How many of them have to die, or null for all. */
  readonly needed: number | null;
  /** Only the mobs close to these places count. With none, all do. */
  readonly near: readonly Point[];
}

/** Yards around a closed door that are closed too, when nothing else is known. */
const DOOR_YARDS = 5;

/** Where a player stands after the entrance. */
const ENTRANCES: ReadonlyMap<string, Point> = new Map([
  ['The Stockade', [48.98, 0.48, -16.39]],
  ['Ragefire Chasm', [0.8, -8.23, -15.53]],
  ['Shadowfang Keep', [-228.19, 2111.41, 76.89]],
  ['The Deadmines', [-14.57, -385.48, 62.46]],
  ['Wailing Caverns', [-158.44, 131.6, -74.26]],
  ['Razorfen Kraul', [1942.27, 1544.23, 83.31]],
  ['Blackfathom Deeps', [-150.23, 106.59, -39.78]],
  ['Uldaman', [-228.86, 46.1, -46.02]],
  ['Gnomeregan', [-329.1, -3.21, -152.85]],
  ['Sunken Temple', [-315.9, 100.2, -131.85]],
  ['Razorfen Downs', [2593.68, 1111.23, 50.95]],
  ["Zul'Farrak", [1212.67, 842.04, 8.93]],
  ['Scarlet Monastery Graveyard', [1687.27, 1050.09, 18.68]],
  ['Scarlet Monastery Library', [253.67, -206.62, 18.68]],
  ['Scarlet Monastery Armory', [1608.1, -318.92, 18.67]],
  ['Scarlet Monastery Cathedral', [853.18, 1319.18, 18.67]],
  ['Lower Blackrock Spire', [78.35, -226.84, 49.77]],
  ['Upper Blackrock Spire', [78.35, -226.84, 49.77]],
  ['Blackrock Depths', [456.93, 34.09, -68.09]],
  ['Scholomance', [190.82, 126.33, 137.23]],
  ['Stratholme Live', [3392.84, -3364.44, 142.97]],
  ['Stratholme Undead', [3590.87, -3643.22, 138.49]],
  ['Maraudon', [755.08, -617.7, -32.92]],
  ["The Shaper's Terrace", [-5908.3, -998.3, 8.6]], // by the pond that everyone jumps into
  ['Hall of Thanes', [-103.8, 5.3, 510.9]], // the foot of the stairs from Ironforge
  ['Ruins of Lordaeron', [1799, 133, 70.5]], // the ramparts of the castle
  ['City of Dalaran', [380.5, 527.5, 42.5]], // the pipe of the sewers
  ['Excavation Site: Wetlands', [-3704, -2417, 165.2]], // the top of the slope into the marsh
  ['Alcaz Prison', [-8797, 2806, 39.9]],
  ['The Drowned City', [-13270, 2060, -68.6]],
  ["Krol'dok Stronghold", [-7655, -3712, 157.8]],
  ['Blackmaw Hold', [3300, 3872, 284]],
  ['Dire Maul East', [47.45, -153.67, -2.71]],
  ['Dire Maul West', [-65.66, 159.56, -3.46]],
  ['Dire Maul North', [254.92, -19.46, -2.56]],
]);

const CLOSED_DOORS: ReadonlyMap<string, readonly KnownDoor[]> = new Map([
  ['City of Dalaran', [{ at: [366, 345, 75], yards: DOOR_YARDS }]], // the left path of the sewers is locked
  // Nobody climbs the banks between the raptors' thicket and the last ruins. Everyone goes around by the dig site.
  ['Excavation Site: Wetlands', [{ at: [-3930, -1855, 154], yards: 110 }, { at: [-3962, -2010, 155], yards: 50 }]],
  // Faldrim's hall is entered from the corridor in the west and left by the one in the southeast.
  ['Hall of Thanes', [{ at: [9, 0, 500], yards: DOOR_YARDS }, { at: [99, 0, 500], yards: DOOR_YARDS }, { at: [-12, -30, 487], yards: DOOR_YARDS }]],
]);

/** Jumps that everyone makes, and that are longer than a route tries by itself, from and to. */
const JUMPS: ReadonlyMap<string, readonly (readonly [from: Point, to: Point])[]> = new Map([
  // On and off the hanging bridge, and down the hole into the pool of the last boss.
  ['Blackmaw Hold', [[[3462, 3433, 297.7], [3462, 3420, 299]], [[3462, 3350, 300.1], [3462, 3340, 306.4]], [[3428, 2942, 135.7], [3462, 2962, -62.8]]]],
]);

/** Where a script brings a boss, or moves one before the fight. For one that comes with another mob, the ID of that mob. */
const SCRIPTED_PLACES: ReadonlyMap<number, Point | number> = new Map<number, Point | number>([
  [643, 642], // Sneed climbs out of his shredder
  [6575, 3975], // Herod's trainees
  [1853, [180.77, -5.43, 75.57]], // Gandling
  [10506, [309.7, 93.5, 101.7]], // Kirtonos
  [14516, [135.5, 155.2, 92.2]], // Darkreaver
  [16118, [-21.7, 141.4, 83.9]], // Kormok
  [7228, [-235.7, 309.6, -47.6]], // Ironaya
  [3654, [150.94, 262.8, -103.9]], // Mutanus
  [5762, [140.6, 228, -100.5]], // Deviate Moccasin
  [12876, [-782.02, -63.59, -45.09]], // Baron Aquanis
  [8580, [-466.51, 95.2, -189.65]], // Atal'alarion
  [8440, [-466.87, 272.31, -90.74]], // Shade of Hakkar
  [8438, 8440],
  [8497, 8440],
  [5720, [-428.5, 117.5, -58.2]], // Weaver
  [5721, [-422.6, 69, -57.8]], // Dreamscythe
  [7273, [1667.5, 1190.6, -2.8]], // Gahz'rilla
  [7275, [1884, 1201.7, 9]], // Shadowpriest Sezz'ziz
  [7796, 7275], // Nekrum
  [7361, [-489.4, -87.6, -147.8]], // Grubbis
  [6215, 7361], // Chomper
  [7355, [2552.44, 856.98, 51.5]], // Tuten'kash
  [7356, [2582.79, 954.39, 52.48]], // Plaguemaw
  [10808, [3614.7, -3187.64, 131.41]], // Timmy the Cruel
  [11058, [3487.1, -3289.7, 131.8]], // Fras Siabi
  [11120, [3571.2, -3003.7, 125]], // Crimson Hammersmith
  [16101, [3421.2, -3056.5, 136.5]], // Jarien
  [10435, [4068.28, -3535.68, 122.77]], // Magistrate Barthilas runs to the Slaughterhouse
  [10439, [4032.64, -3378.55, 119.75]], // Ramstein
  [11121, [3820.7, -3706.2, 143.5]], // Black Guard Swordsmith
  [9027, [644.3, -175.99, -53.74]], // the Ring of Law has one of six
  [9028, 9027],
  [9029, 9027],
  [9030, 9027],
  [9031, 9027],
  [9032, 9027],
  [9476, [821.91, -338.38, -50.13]], // Watchman Doomgrip
  [9537, [856.09, -149.75, -49.67]], // Hurley Blackbreath
  [9541, 9537],
  [9398, [379.5, -192, -69.7]], // Twilight's Hammer Executioner
  [9437, [815.3, -168.7, -49.7]], // dark keepers and their guards
  [9438, [862.5, -309.7, -49.9]],
  [9443, [802.8, -245.2, -43.2]],
  [9445, 9443],
  [10268, [-194, -338, 65]], // Gizrul runs to the group in Halycon's den
  [10584, [-24, -391.9, 48.6]], // Urok Doomhowl
  [16080, [-16.8, -454.4, -18.6]], // Mor Grayhoof
  [10264, [51.11, -266.05, 92.88]], // Solakar Flamewreath
  [10339, [163.62, -420.33, 110.47]], // Gyth, Rend, and their waves in the stadium
  [10429, 10339],
  [10447, 10339],
  [10742, 10339],
  [16042, [57.6, -537.3, 110.9]], // Lord Valthalak
  [16097, [261.1, -437.2, -120]], // Isalien
  [14351, [546, 535.3, 25.5]], // Gordok Bushwacker
]);

const GATES: readonly KnownGate[] = [
  // The trolls on the balconies hold up the barrier of Jammal'an.
  { dungeon: 'Sunken Temple', bossId: 5710, mobIds: [5712, 5713, 5714, 5715, 5716, 5717], needed: null, near: [] },
  // The guards of the five pylons hold up the force field of Immol'thar.
  { dungeon: 'Dire Maul West', bossId: 11496, mobIds: [11480, 11483], needed: null, near: [] },
  // Two torches light the braziers of the Lyceum, which open the doors to Magmus.
  { dungeon: 'Blackrock Depths', bossId: 9938, mobIds: [9956], needed: 2, near: [] },
  // The acolytes of the ziggurats, and the abominations before Ramstein.
  { dungeon: 'Stratholme Undead', bossId: 10439, mobIds: [10399, 10416, 10417], needed: null, near: [] },
  {
    dungeon: 'Upper Blackrock Spire',
    bossId: 9816,
    mobIds: [9818, 9819],
    needed: null,
    // The seven rooms with runes open the way to Emberseer.
    near: [[155.3, -286.1, 70.9], [155.3, -353, 70.8], [215.2, -334.7, 76.8], [125.4, -340.5, 70.9], [228.8, -301.5, 76.9], [124.8, -298, 70.9], [192.7, -258.4, 76.9]],
  },
  // Those who hold Emberseer.
  { dungeon: 'Upper Blackrock Spire', bossId: 9816, mobIds: [10316], needed: null, near: [] },
  // The keepers of the ward of Agathelos.
  { dungeon: 'Razorfen Kraul', bossId: 4422, mobIds: [4625], needed: null, near: [] },
  // The stone keepers open the way to Archaedas.
  { dungeon: 'Uldaman', bossId: 2748, mobIds: [4857], needed: null, near: [] },
  // The raptors of the four panels open the way to Nanaya.
  { dungeon: "The Shaper's Terrace", bossId: 261809, mobIds: [261974, 262297, 272561, 262081], needed: null, near: [] },
];

/** The boss that has to die before another one shows up or fights: the later boss, and the earlier one. */
const EARLIER_BOSSES: ReadonlyMap<number, number> = new Map([
  // The key of the Executioner opens the cages on the pyramid of Zul'Farrak. Sezz'ziz and Nekrum end the waves, and then Bly
  // turns on the group.
  [7275, 7274],
  [7796, 7274],
  [7604, 7275],
  [10268, 10220], // Halycon's death calls Gizrul
  [9938, 9039], // the way to Magmus goes through the Seven
  [272561, 261811], // Tor'Rel patrols the path by the gate of Vitrix
  [257016, 255391],
  [256236, 255391],
  [260202, 260042],
]);

/** Bosses whose place in the client's own order is wrong, or whose name the client spells in another way. */
const BOSS_ORDER: ReadonlyMap<number, number> = new Map([
  [10812, 6600], // the last fight of Stratholme's living side starts with Dathrohan
  [10516, 1500], // the Unforgiven by the gate, whom the client numbers after Dathrohan
  [5709, 8000], // Eranikus only wakes when Jammal'an is dead
  [255997, 0], // Alcaz Prison
  [255391, 100],
  [263886, 500], // the Drowned City and Krol'dok Stronghold
  [260202, 3000],
  [259281, 4000],
  [264773, 4700],
  [258968, 5000],
  [247206, 1], // Blackmaw Hold
  [247195, 2],
  [247198, 3],
  [247231, 4],
  [247209, 5],
  [247207, 6],
  [247234, 7],
]);

export { BOSS_ORDER, CLOSED_DOORS, DOOR_YARDS, EARLIER_BOSSES, ENTRANCES, GATES, JUMPS, SCRIPTED_PLACES };
export type { KnownDoor, KnownGate, Point };
