import { describe, expect, it } from 'vitest';
import { createTestDump } from '../testing/dump.ts';
import { type Roams, findMovements } from './movement.ts';
import { TABLES } from './tables.ts';

const CORNERS = [{ Point: 2, PositionX: 10.4, PositionY: 0, PositionZ: 5 }, { Point: 1, PositionX: 0, PositionY: 0, PositionZ: 5 }];
const PATH = [0, 0, 5, 10, 0, 5];

const findAll = (tables: Parameters<typeof createTestDump>[0]): Readonly<Record<string, Roams>> => {
  const dump = createTestDump(tables);
  return Object.fromEntries(findMovements(dump, dump.getRows(TABLES.spawnPoints)));
};

describe('findMovements', () => {
  it('follows the path of the point, in order', () => {
    expect(findAll({ spawnPoints: [{ guid: 1, id: 5, MovementType: 2 }], pointPaths: CORNERS.map((corner) => ({ Id: 1, ...corner })) })).toEqual({ 1: PATH });
  });

  it('follows the path of the creature when the point has none', () => {
    const creaturePaths = [...CORNERS.map((corner) => ({ Entry: 5, ...corner })), { Entry: 5, PathId: 1, Point: 3, PositionX: 99 }];
    expect(findAll({ spawnPoints: [{ guid: 1, id: 5, MovementType: 2 }], creaturePaths })).toEqual({ 1: PATH });
  });

  it('follows the path of the group', () => {
    const tables = { formations: [{ Id: 8, PathId: 30, MovementType: 2 }], groupPoints: [{ Id: 8, Guid: 1 }], sharedPaths: CORNERS.map((corner) => ({ PathId: 30, ...corner })) };
    expect(findAll({ spawnPoints: [{ guid: 1, id: 5 }], ...tables })).toEqual({ 1: PATH });
  });

  it('wanders about, or stands still', () => {
    expect(findAll({ spawnPoints: [{ guid: 1, MovementType: 1, spawndist: 4.6 }, { guid: 2, MovementType: 0, spawndist: 5 }] })).toEqual({ 1: 5 });
  });

  it('follows a leader along its path', () => {
    const spawnPoints = [2, 0, 0].map((MovementType, index) => ({ guid: index + 1, MovementType }));
    const leaders = [{ guid: 2, master_guid: 1, flag: 512 }, { guid: 3, master_guid: 1, flag: 2 }];
    expect(findAll({ spawnPoints, leaders, pointPaths: CORNERS.map((corner) => ({ Id: 1, ...corner })) })).toEqual({ 1: PATH, 2: PATH });
  });
});
