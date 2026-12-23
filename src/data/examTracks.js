import { isTrackEnabled } from '../config/release.js';
import * as packRegistry from './packRegistry.js';

export const GENERIC_EXAM_PRESETS = [
  {
    id: 'quick-10',
    labelKey: 'examPreset.quick10',
    questionCount: 10,
    timerMode: 'auto',
  },
  {
    id: 'quiz-20',
    labelKey: 'examPreset.quiz20',
    questionCount: 20,
    timerMode: 'auto',
  },
  {
    id: 'mock-30',
    labelKey: 'examPreset.mock30',
    questionCount: 30,
    timerMode: 'auto',
  },
  {
    id: 'full',
    labelKey: 'examPreset.full',
    questionCount: 'all',
    timerMode: 'auto',
  },
];

const ALL_EXAM_TRACKS = [
  {
    id: 'hu-erettsegi-geo',
    subject: 'geography',
    title: 'Magyar Érettségi',
    subtitle: 'Földrajz topográfia',
    summary: 'Világ természetföldrajz, Magyarország, Európa és a világ államai',
    description:
      'A teljes közép- és emelt szintű érettségi topográfiai névanyag egy helyen, időzített próbavizsgákkal.',
    badge: 'Érettségi',
    packIds: [
      'world-landforms-erettsegi',
      'world-hydrography-20',
      'hungary-physical',
      'hungary-counties',
      'hungary-county-seats',
      'europe-countries',
      'europe-capitals',
      'world-countries',
      'world-capitals',
    ],
    combinedPackId: 'world-erettsegi-combined',
    recommendedExamTier: 'medium',
    presets: [
      {
        id: 'erettsegi-i',
        labelKey: 'examPreset.erettsegiI',
        summaryLabelKey: 'examPreset.erettsegiIName',
        packId: 'world-erettsegi-combined',
        defaultLevel: 'kozep',
        allowedLevels: ['kozep', 'emelt'],
        questionCount: 20,
        timerMode: 'fixed',
        fixedTimeSec: 1200,
        examTier: 'medium',
      },
      {
        id: 'hu-erettsegi-20',
        labelKey: 'examPreset.huMock20',
        packId: 'hungary-physical',
        defaultLevel: 'kozep',
        allowedLevels: ['kozep', 'emelt'],
        questionCount: 20,
        timerMode: 'auto',
        examTier: 'medium',
      },
      {
        id: 'eu-erettsegi-20',
        labelKey: 'examPreset.euMock20',
        packId: 'europe-countries',
        defaultLevel: 'kozep',
        allowedLevels: ['kozep', 'emelt'],
        questionCount: 20,
        timerMode: 'auto',
        examTier: 'medium',
      },
      {
        id: 'quick-10',
        labelKey: 'examPreset.quick10',
        questionCount: 10,
        timerMode: 'auto',
      },
      {
        id: 'mock-30',
        labelKey: 'examPreset.mock30',
        questionCount: 30,
        timerMode: 'auto',
      },
      {
        id: 'full',
        labelKey: 'examPreset.full',
        questionCount: 'all',
        timerMode: 'auto',
      },
    ],
  },
];

export const EXAM_TRACKS = ALL_EXAM_TRACKS.filter((track) => isTrackEnabled(track.id))
  .map((track) => {
    const packIds = track.packIds.filter((pid) => packRegistry.hasPack(pid));
    const combinedPackId =
      track.combinedPackId && packRegistry.hasPack(track.combinedPackId)
        ? track.combinedPackId
        : null;
    const presets = Array.isArray(track.presets)
      ? track.presets.map((preset) => ({
          ...preset,
          packId:
            preset.packId && packRegistry.hasPack(preset.packId) ? preset.packId : undefined,
        }))
      : [];
    return {
      ...track,
      packIds,
      combinedPackId,
      presets,
    };
  })
  .filter((track) => track.packIds.length > 0 || Boolean(track.combinedPackId));

const TRACKS_BY_ID = new Map(EXAM_TRACKS.map((t) => [t.id, t]));

export function getExamTracksBySubject(subjectId) {
  if (typeof subjectId !== 'string') return [];
  return EXAM_TRACKS.filter((t) => t.subject === subjectId);
}

export function getExamTracksForPack(packId) {
  if (typeof packId !== 'string') return [];
  const pack = packRegistry.hasPack(packId) ? packRegistry.getPackById(packId) : null;
  const declared = Array.isArray(pack?.examTracks) ? pack.examTracks : [];
  return EXAM_TRACKS.filter(
    (track) =>
      track.combinedPackId === packId ||
      track.packIds.includes(packId) ||
      declared.includes(track.id)
  );
}

export function hasExamTrack(id) {
  return typeof id === 'string' && TRACKS_BY_ID.has(id);
}

export function getExamTrackById(id) {
  return (typeof id === 'string' && TRACKS_BY_ID.get(id)) || null;
}
