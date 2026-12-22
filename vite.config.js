import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv } from 'vite';
import { RELEASE_CONFIG, isStageEnabled } from './release.config.js';

function parseBoolEnv(val) {
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return undefined;
}

function collectEnabledIds(stageMap, channel) {
  return Object.entries(stageMap || {})
    .filter(([, stage]) => isStageEnabled(stage, channel))
    .map(([id]) => id);
}

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const channel =
    env.VITE_RELEASE_CHANNEL === 'dev'
      ? 'dev'
      : env.VITE_RELEASE_CHANNEL === 'prod'
        ? 'prod'
        : command === 'serve' || mode === 'development' || mode === 'dev'
          ? 'dev'
          : 'prod';

  const resolvedFeatures = {};
  for (const [key, stage] of Object.entries(RELEASE_CONFIG.features || {})) {
    const override = parseBoolEnv(env[`VITE_FEATURE_${key.toUpperCase()}`]);
    resolvedFeatures[key] = override !== undefined ? override : isStageEnabled(stage, channel);
  }

  const enabledPackIds = collectEnabledIds(RELEASE_CONFIG.packs, channel);
  const enabledSubjectIds = collectEnabledIds(RELEASE_CONFIG.subjects, channel);
  const enabledTrackIds = collectEnabledIds(RELEASE_CONFIG.examTracks, channel);

  return {
    base: './',
    plugins: [svelte()],
    define: {
      __RELEASE_CHANNEL__: JSON.stringify(channel),
      __FEATURE_PERF_LAB__: JSON.stringify(Boolean(resolvedFeatures.perfLab)),
      __FEATURE_SUITE_HUB__: JSON.stringify(Boolean(resolvedFeatures.suiteHub)),
      __RELEASE_FEATURES__: JSON.stringify(resolvedFeatures),
      __ENABLED_PACK_IDS__: JSON.stringify(enabledPackIds),
      __ENABLED_SUBJECT_IDS__: JSON.stringify(enabledSubjectIds),
      __ENABLED_TRACK_IDS__: JSON.stringify(enabledTrackIds),
    },
  };
});
