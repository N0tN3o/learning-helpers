import { WORLD_LANDFORMS_PACK } from './packs/world-landforms-101.js';
import { WORLD_HYDROGRAPHY_PACK } from './packs/world-hydrography-20.js';

export const DEFAULT_PACK_ID = WORLD_LANDFORMS_PACK.id;

export const PACKS = [WORLD_LANDFORMS_PACK, WORLD_HYDROGRAPHY_PACK];

const PACKS_BY_ID = new Map(PACKS.map((p) => [p.id, p]));

export function getAllPacks() {
  return PACKS;
}

export function hasPack(id) {
  return typeof id === 'string' && PACKS_BY_ID.has(id);
}

export function getPackById(id) {
  return (typeof id === 'string' && PACKS_BY_ID.get(id)) || WORLD_LANDFORMS_PACK;
}
