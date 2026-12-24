import { describe, expect, it } from 'vitest';
import { planMaps } from './map-plan.ts';
import type { MapTables } from './map-tables.ts';
import { findZoneMaps } from './maps.ts';

const FELWOOD = 1448;
const AREA = 361;
const tables: MapTables = {
  maps: [
    { ID: FELWOOD, Name_lang: 'Felwood', Type: 3, System: 0 },
    { ID: 1414, Name_lang: 'Kalimdor', Type: 2, System: 0 },
    { ID: 77, Name_lang: 'Felwood', Type: 3, System: 0 },
  ],
  assignments: [
    { UiMapID: 1414, AreaID: AREA },
    { UiMapID: FELWOOD, AreaID: AREA },
    { UiMapID: 77, AreaID: AREA },
    { UiMapID: FELWOOD, AreaID: 0 },
  ],
  arts: [{ UiMapID: FELWOOD, UiMapArtID: 9, PhaseID: 0 }, { UiMapID: FELWOOD, UiMapArtID: 10, PhaseID: 5 }],
  tiles: [
    { UiMapArtID: 9, LayerIndex: 0, RowIndex: 0, ColIndex: 1, FileDataID: 101 },
    { UiMapArtID: 9, LayerIndex: 0, RowIndex: 0, ColIndex: 0, FileDataID: 100 },
    { UiMapArtID: 10, LayerIndex: 0, RowIndex: 0, ColIndex: 0, FileDataID: 999 },
  ],
  overlays: [{ ID: 5, UiMapArtID: 9, OffsetX: 30, OffsetY: 40, TextureWidth: 300, TextureHeight: 200 }],
  overlayTiles: [
    { WorldMapOverlayID: 5, LayerIndex: 0, RowIndex: 0, ColIndex: 1, FileDataID: 201 },
    { WorldMapOverlayID: 6, LayerIndex: 0, RowIndex: 0, ColIndex: 0, FileDataID: 300 },
  ],
};

describe('findZoneMaps', () => {
  it('takes the first zone map of an area', () => {
    expect(findZoneMaps(tables)).toEqual(new Map([[AREA, { pictureId: FELWOOD, name: 'Felwood' }]]));
  });
});

describe('planMaps', () => {
  it('puts the uncovered parts on top of the ground', () => {
    expect(planMaps(tables, new Set([FELWOOD]))).toEqual([{
      pictureId: FELWOOD,
      width: 512,
      height: 256,
      tiles: [
        { fileId: 101, left: 256, top: 0, width: 256, height: 256 },
        { fileId: 100, left: 0, top: 0, width: 256, height: 256 },
        { fileId: 201, left: 286, top: 40, width: 44, height: 200 },
      ],
      tileKey: '0.0.100,0.1.101,5.201',
    }]);
  });

  it('leaves out a map without tiles', () => {
    expect(planMaps(tables, new Set([77, 1414]))).toEqual([]);
  });
});
