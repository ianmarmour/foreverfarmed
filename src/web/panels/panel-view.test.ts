import { expect, it } from 'vitest';
import { readPanelView } from './panel-view.ts';

it.each([
  ['/grinding/mob/7441', { kind: 'mob', id: 7441 }],
  ['/grinding/item/12803', { kind: 'item', id: 12_803 }],
  ['/grinding', null],
  ['/mob/7441', null],
  ['/', null],
])('the address %s opens %j', (address, view) => expect(readPanelView(address)).toEqual(view));
