import { describe, expect, it } from 'vitest';
import { EXPECTED_HOUSES, type HouseOption, describeHouse, findHouse, switchHouse } from './houses.ts';

const createHouse = (key: string, region: string, ruleset: string, faction: HouseOption['faction']): HouseOption => ({ key, region, ruleset, faction });

const ALLIANCE = createHouse('eu-110', 'eu', 'PvP', 'alliance');
const HOUSES = [
  ALLIANCE,
  createHouse('eu-111', 'eu', 'Normal', 'alliance'),
  createHouse('eu-113', 'eu', 'PvP', 'horde'),
  createHouse('us-119', 'us', 'Roleplay', 'horde'),
];

describe('findHouse', () => {
  it('finds a house by its key', () => expect(findHouse(HOUSES, 'eu-113')?.faction).toBe('horde'));
  it('falls back to the first one', () => expect(findHouse(HOUSES, 'eu-999')).toBe(ALLIANCE));
  it('finds nothing when there are no houses', () => expect(findHouse([], 'eu-110')).toBeUndefined());
});

describe('switchHouse', () => {
  it.each([
    ['the exact house', { ruleset: 'Normal' }, 'eu-111'],
    ['the PvP house of a faction without the ruleset', { ruleset: 'Roleplay', faction: 'horde' }, 'eu-113'],
    ['the only house of a region', { region: 'us' }, 'us-119'],
    ['nothing in a region without houses', { region: 'kr' }, undefined],
  ] as const)('leads to %s', (_, change, key) => expect(switchHouse(HOUSES, ALLIANCE, change)?.key).toBe(key));
});

it('describes a house in words', () => expect(describeHouse(createHouse('us-125', 'us', 'Roleplay PvP', 'neutral'))).toBe('US Roleplay PvP Blackwater'));

it('expects twelve houses in each region', () => {
  expect(EXPECTED_HOUSES).toHaveLength(24);
  expect(EXPECTED_HOUSES[0]).toEqual(ALLIANCE);
});
