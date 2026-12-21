import { isTrackEnabled } from '../config/release.js';
import * as packRegistry from './packRegistry.js';

const ALL_EXAM_TRACKS = [
  {
    id: 'hu-erettsegi-geo',
    subject: 'geography',
    title: 'Magyar Érettségi — Földrajz',
    subtitle: 'Közép- és emelt szintű topográfiai névanyag',
    badge: 'Érettségi',
    packIds: ['world-landforms-erettsegi', 'world-hydrography-20'],
    recommendedExamTier: 'medium',
  },
];

export const EXAM_TRACKS = ALL_EXAM_TRACKS.filter((track) => isTrackEnabled(track.id))
  .map((track) => ({
    ...track,
    packIds: track.packIds.filter((pid) => packRegistry.hasPack(pid)),
  }))
  .filter((track) => track.packIds.length > 0);

const TRACKS_BY_ID = new Map(EXAM_TRACKS.map((t) => [t.id, t]));

export function getExamTracksBySubject(subjectId) {
  if (typeof subjectId !== 'string') return [];
  return EXAM_TRACKS.filter((t) => t.subject === subjectId);
}

export function hasExamTrack(id) {
  return typeof id === 'string' && TRACKS_BY_ID.has(id);
}

export function getExamTrackById(id) {
  return (typeof id === 'string' && TRACKS_BY_ID.get(id)) || null;
}
