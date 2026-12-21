import { defineConfig, loadEnv } from 'vite';
import { RELEASE_CONFIG, isStageEnabled } from './release.config.js';

function parseBoolEnv(val) {
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return undefined;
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

  const enabledPackIds = Object.entries(RELEASE_CONFIG.packs || {})
    .filter(([, stage]) => isStageEnabled(stage, channel))
    .map(([id]) => id);

  return {
    base: './',
    define: {
      __RELEASE_CHANNEL__: JSON.stringify(channel),
      __FEATURE_PERF_LAB__: JSON.stringify(Boolean(resolvedFeatures.perfLab)),
      __RELEASE_FEATURES__: JSON.stringify(resolvedFeatures),
      __ENABLED_PACK_IDS__: JSON.stringify(enabledPackIds),
    },
  };
});
