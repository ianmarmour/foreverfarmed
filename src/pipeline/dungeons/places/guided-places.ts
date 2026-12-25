// Where the bosses of the new dungeons stand. Nobody has recorded their spawns. These are the landmarks on the client's own
// maps, such as ponds, gates, and round rooms, where two written guides agree that each boss is: Warcraft Tavern's, and
// forg.gg's, Method's, or wow.gg's, as of December 2026. Their other mobs stay without a place.
import type { Dungeon } from '../../../schema/dungeon.ts';
import type { RunSpawns } from './spawn-file.ts';

/** A boss and its place in world yards. */
type GuidedBoss = readonly [mobId: number, x: number, y: number, z: number];

interface GuidedDungeon {
  readonly name: string;
  readonly mapId: number;
  readonly bosses: readonly GuidedBoss[];
}

const GUIDED_DUNGEONS: readonly GuidedDungeon[] = [
  {
    name: "The Shaper's Terrace",
    mapId: 3001,
    bosses: [
      [261974, -5888, -871.8, 111], // Cinder
      [253201, -5639.1, -887.5, 20], // Titanosaur
      [262297, -5457.1, -796.4, 20], // Snowtalon
      [261811, -5607.8, -1494.8, 40], // Tor'Rel
      [272561, -5538.1, -1341.2, 32], // Vitrix
      [262127, -5815.5, -1763.6, 18], // Direhorn Matriarch
      [261812, -5926.4, -1496.2, 3], // Thunderhoof
      [261813, -5886.6, -1190.4, 2], // Venomridge
      [262081, -5919.3, -1251.6, 9], // Bolt
      [261809, -5845.3, -1597.2, 37], // Nanaya
      [261993, -6097.1, -1900.1, 53], // King Op
    ],
  },
  {
    name: 'Alcaz Prison',
    mapId: 2994,
    bosses: [
      [255997, -8797, 2966, 18], // Ca'zass
      [255391, -8886, 2888, 13.2], // Overseer Wrex
      [257016, -8812, 2966, 5.8], // Katerina
      [255702, -8892, 2966, 5.8], // Blazeroar
      [256236, -8763, 2854, 13.2], // the Questioner
    ],
  },
  {
    name: 'The Drowned City',
    mapId: 2970,
    bosses: [
      [258905, -13325, 2470, 0.6], // Zul'Alai
      [263886, -13490, 2605, -58.3], // Primeval Elemental
      [264172, -13610, 2790, -34], // Umbra
      [258924, -13515, 2800, -10.8], // Var'Taka
      [260042, -13095, 2715, -32.6], // Dreadrise
      [260202, -13325, 3075, -7.8], // Deathless Marrow
      [260243, -13320, 3350, -0.6], // Min'loth
    ],
  },
  {
    name: "Krol'dok Stronghold",
    mapId: 3039,
    bosses: [
      [258966, -7545, -3830, 125.7], // Grox
      [258972, -7520, -4060, 150.7], // Zarmok
      [259281, -7455, -4290, 157], // Ashka
      [258964, -7315, -4025, 264.2], // Nar'gurk
      [264773, -7130, -4480, 242], // Bossman Toof
      [258968, -6850, -4580, 241.3], // Mugg
    ],
  },
  {
    name: 'Blackmaw Hold',
    mapId: 2974,
    bosses: [
      [247206, 3370, 3565, 359], // Impaan
      [247195, 3725, 3375, 284], // Withermaw
      [247198, 3330, 3370, 253.5], // Bonesnout
      [269104, 3300, 3305, 262], // Moontouched Wanderer
      [247231, 3250, 2912, 204], // Unbound Spirit
      [247209, 3660, 2895, 172], // Bloodmane
      [247207, 3470, 2950, 136], // Behemoth
      [247234, 3500, 3010, -62.6], // Varrox
    ],
  },
];

/** The places of the bosses that each dungeon has, by its name. */
const listGuidedSpawns = (dungeons: Readonly<Record<string, Dungeon>>): readonly (readonly [name: string, spawns: RunSpawns])[] =>
  GUIDED_DUNGEONS.flatMap(({ name, mapId, bosses }) => {
    const bossIds = new Set(dungeons[name]?.bossIds);
    const mobs = bosses.filter(([mobId]) => bossIds.has(mobId)).map(([mobId, x, y, z]) => ({ mobId, x, y, z, count: 1, roams: null }));
    return bossIds.size === 0 ? [] : [[name, { mapId, place: name, calmIds: [], mobs, objects: [] }]];
  });

export { listGuidedSpawns };
