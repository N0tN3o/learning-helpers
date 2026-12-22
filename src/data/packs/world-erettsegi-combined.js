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
    title: 'Teljes topográfia',
    subtitle: 'Felszínformák + Vízrajz • 177 elem',
    hubTitle: 'Teljes topográfia',
    hubSubtitle: 'Felszínformák + Vízrajz',
    summary: 'Minden szárazföldi és vízrajzi elem egy térképen',
    description:
      'Vegyes gyakorlás és összetett vizsgafelkészülés a teljes tananyagból.',
  },
  [WORLD_LANDFORMS_ERETTSEGI_PACK, WORLD_HYDROGRAPHY_PACK],
  {
    layerOrder: ['tenger', 'osfold', 'siksag', 'rog', 'lanc', 'folyo', 'to', 'szoros', 'vulkan'],
  }
);
