import { composeCombinedPack } from '../packComposer.js';
import { WORLD_HYDROGRAPHY_PACK } from './world-hydrography-20.js';
import { WORLD_LANDFORMS_ERETTSEGI_PACK } from './world-landforms-erettsegi.js';

export const WORLD_ERETTSEGI_COMBINED_PACK = composeCombinedPack(
  {
    id: 'world-erettsegi-combined',
    subject: 'geography',
    packGroup: 'world-physical',
    packGroupLabel: 'Világ természetföldrajza',
    topic: 'combined',
    examTracks: ['hu-erettsegi-geo'],
    renderer: 'geo-map-canvas',
    tier: 'free',
    title: 'Teljes topográfia (Felszínformák + Vízrajz)',
    subtitle: 'Kombinált érettségi névanyag • 177 elem',
  },
  [WORLD_LANDFORMS_ERETTSEGI_PACK, WORLD_HYDROGRAPHY_PACK],
  {
    layerOrder: ['tenger', 'osfold', 'siksag', 'rog', 'lanc', 'folyo', 'to', 'szoros', 'vulkan'],
  }
);
