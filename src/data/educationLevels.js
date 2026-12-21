export const EDUCATION_LEVEL_ORDER = ['all', 'altalanos', 'kozep', 'emelt'];

export const EDUCATION_LEVELS = {
  all: { id: 'all', labelKey: 'level.all', shortKey: 'level.allShort' },
  altalanos: { id: 'altalanos', labelKey: 'level.altalanos', shortKey: 'level.altalanosShort' },
  kozep: { id: 'kozep', labelKey: 'level.kozep', shortKey: 'level.kozepShort' },
  emelt: { id: 'emelt', labelKey: 'level.emelt', shortKey: 'level.emeltShort' },
};

export const VALID_FEATURE_LEVELS = new Set(['altalanos', 'kozep', 'emelt']);

export function isValidEducationLevel(level) {
  return typeof level === 'string' && Object.prototype.hasOwnProperty.call(EDUCATION_LEVELS, level);
}

export function featureMatchesLevel(feature, selectedLevel) {
  if (!selectedLevel || selectedLevel === 'all') return true;
  if (!Array.isArray(feature?.levels) || feature.levels.length === 0) return false;
  return feature.levels.includes(selectedLevel);
}
