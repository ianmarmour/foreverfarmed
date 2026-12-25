import { describe, expect, it } from 'vitest';
import { createTestDump } from '../testing/dump.ts';
import { listSpawnPoints } from './spawn-points.ts';

const RARE = 5;
const WOLF = 6;

describe('listSpawnPoints', () => {
  it('has the creature of a point there all the time', () => {
    const [point] = listSpawnPoints(createTestDump({ spawnPoints: [{ guid: 1, id: WOLF }] }));
    expect(point).toMatchObject({ pointId: 1, occupants: [{ creatureId: WOLF, share: 1 }], upShare: 1 });
  });

  it('shares a point that picks one of its own creatures evenly', () => {
    const [point] = listSpawnPoints(createTestDump({ spawnPoints: [{ guid: 1 }], pointCreatures: [{ guid: 1, entry: RARE }, { guid: 1, entry: WOLF }] }));
    expect(point?.occupants).toEqual([{ creatureId: RARE, share: 0.5 }, { creatureId: WOLF, share: 0.5 }]);
  });

  it('keeps the limits of a group, and gives the rest to the others', () => {
    const [point] = listSpawnPoints(
      createTestDump({
        spawnPoints: [1, 2, 3, 4].map((guid) => ({ guid })),
        groups: [{ Id: 8 }],
        groupPoints: [1, 2, 3, 4].map((Guid) => ({ Id: 8, Guid })),
        groupMembers: [{ Id: 8, Entry: RARE, MaxCount: 1 }, { Id: 8, Entry: WOLF }],
      }),
    );
    expect(point?.occupants).toEqual([{ creatureId: RARE, share: 0.25 }, { creatureId: WOLF, share: 0.75 }]);
  });

  it('follows the chances of a group', () => {
    const [point] = listSpawnPoints(createTestDump({ spawnPoints: [{ guid: 1 }], groups: [{ Id: 8 }], groupPoints: [{ Id: 8, Guid: 1 }], groupMembers: [{ Id: 8, Entry: RARE, Chance: 20 }, { Id: 8, Entry: WOLF }] }));
    expect(point?.occupants).toEqual([{ creatureId: RARE, share: 0.2 }, { creatureId: WOLF, share: 0.8 }]);
  });

  it('has a point with nothing on record empty', () => {
    expect(listSpawnPoints(createTestDump({ spawnPoints: [{ guid: 1 }] }))[0]?.occupants).toEqual([]);
  });

  it('counts a point in part when only some of its group are in use', () => {
    const points = listSpawnPoints(createTestDump({ spawnPoints: [{ guid: 1, id: WOLF }, { guid: 2, id: WOLF }], groups: [{ Id: 8, MaxCount: 1 }], groupPoints: [{ Id: 8, Guid: 1 }, { Id: 8, Guid: 2 }] }));
    expect(points.map(({ upShare }) => upShare)).toEqual([0.5, 0.5]);
  });

  it('counts a point in part when only some of its pool are in use', () => {
    const points = listSpawnPoints(
      createTestDump({ spawnPoints: [{ guid: 1, id: RARE }, { guid: 2, id: RARE }, { guid: 3, id: WOLF }, { guid: 4, id: WOLF }], creaturePools: [{ id: RARE, pool_entry: 3 }], pointPools: [{ guid: 3, pool_entry: 3 }], poolLimits: [{ entry: 3, max_limit: 1 }] }),
    );
    expect(points.map(({ upShare }) => upShare)).toEqual([1 / 3, 1 / 3, 1 / 3, 1]);
  });
});
