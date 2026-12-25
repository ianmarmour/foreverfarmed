import { expect, it } from 'vitest';
import { readPanelView } from './panel-view.ts';

it.each([
  ['/grinding/mob/7441', { kind: 'mob', tab: 'grinding', id: 7441 }],
  ['/dungeons/item/12803', { kind: 'item', tab: 'dungeons', id: 12_803 }],
  ['/dungeons/the-stockade', { kind: 'dungeon', tab: 'dungeons', name: 'the-stockade' }],
  ['/dungeons/mob', { kind: 'dungeon', tab: 'dungeons', name: 'mob' }],
  ['/grinding', null],
  ['/mob/7441', null],
  ['/', null],
])('the address %s opens %j', (address, view) => expect(readPanelView(address)).toEqual(view));
