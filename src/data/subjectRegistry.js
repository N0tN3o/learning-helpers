import { isSubjectEnabled } from '../config/release.js';

const ALL_SUBJECTS = [
  {
    id: 'geography',
    title: 'Földrajz',
    subtitle: 'Interaktív topográfiai vaktérképek és gyakorlók',
    icon: 'globe',
    accent: 'sky',
  },
];

const filteredSubjects = ALL_SUBJECTS.filter((s) => isSubjectEnabled(s.id));

export const SUBJECTS = filteredSubjects.length > 0 ? filteredSubjects : [ALL_SUBJECTS[0]];
export const DEFAULT_SUBJECT_ID = SUBJECTS[0].id;

const SUBJECTS_BY_ID = new Map(SUBJECTS.map((s) => [s.id, s]));

export function getEnabledSubjects() {
  return SUBJECTS;
}

export function hasSubject(id) {
  return typeof id === 'string' && SUBJECTS_BY_ID.has(id);
}

export function getSubjectById(id) {
  return (typeof id === 'string' && SUBJECTS_BY_ID.get(id)) || SUBJECTS[0];
}
