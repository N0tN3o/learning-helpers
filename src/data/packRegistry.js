import { isPackEnabled } from '../config/release.js';
import { WORLD_LANDFORMS_PACK } from './packs/world-landforms-101.js';
import { WORLD_LANDFORMS_ERETTSEGI_PACK } from './packs/world-landforms-erettsegi.js';
import { WORLD_HYDROGRAPHY_PACK } from './packs/world-hydrography-20.js';
import { WORLD_ERETTSEGI_COMBINED_PACK } from './packs/world-erettsegi-combined.js';
import { EUROPE_COUNTRIES_PACK } from './packs/europe-countries.js';
import { EUROPE_CAPITALS_PACK } from './packs/europe-capitals.js';
import { HUNGARY_PHYSICAL_PACK } from './packs/hungary-physical.js';
import { HUNGARY_COUNTIES_PACK } from './packs/hungary-counties.js';
import { HUNGARY_COUNTY_SEATS_PACK } from './packs/hungary-county-seats.js';
import { WORLD_COUNTRIES_PACK } from './packs/world-countries.js';
import { WORLD_CAPITALS_PACK } from './packs/world-capitals.js';

const ALL_PACKS = [
  WORLD_LANDFORMS_PACK,
  WORLD_LANDFORMS_ERETTSEGI_PACK,
  WORLD_HYDROGRAPHY_PACK,
  WORLD_ERETTSEGI_COMBINED_PACK,
  EUROPE_COUNTRIES_PACK,
  EUROPE_CAPITALS_PACK,
  HUNGARY_PHYSICAL_PACK,
  HUNGARY_COUNTIES_PACK,
  HUNGARY_COUNTY_SEATS_PACK,
  WORLD_COUNTRIES_PACK,
  WORLD_CAPITALS_PACK,
];
const filteredPacks = ALL_PACKS.filter((p) => isPackEnabled(p.id));

export const PACKS = filteredPacks.length > 0 ? filteredPacks : [WORLD_LANDFORMS_PACK];
export const DEFAULT_PACK_ID = PACKS[0].id;

const PACKS_BY_ID = new Map(PACKS.map((p) => [p.id, p]));

export function getAllPacks() {
  return PACKS;
}

export function hasPack(id) {
  return typeof id === 'string' && PACKS_BY_ID.has(id);
}

export function getPackById(id) {
  return (typeof id === 'string' && PACKS_BY_ID.get(id)) || PACKS[0];
}

export function getPacksBySubject(subjectId) {
  if (typeof subjectId !== 'string') return [];
  return PACKS.filter((p) => p.subject === subjectId);
}

export function getPacksInGroup(packOrGroupId, packs = PACKS) {
  if (!packOrGroupId) return [];
  const isObj = typeof packOrGroupId === 'object';
  const groupId = isObj ? packOrGroupId.packGroup : packOrGroupId;
  if (typeof groupId !== 'string' || !groupId) {
    return isObj ? [packOrGroupId] : [];
  }
  const matches = packs.filter((p) => p.packGroup === groupId);
  if (matches.length === 0 && isObj) return [packOrGroupId];
  return matches;
}
