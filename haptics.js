'use strict';

(function (root, factory) {
  const haptics = factory();
  if (typeof module === 'object' && module.exports) module.exports = haptics;
  if (root) root.LunaHaptics = haptics;
})(typeof globalThis === 'undefined' ? null : globalThis, function () {
  function normalizePattern(pattern) {
    const values = Array.isArray(pattern) ? pattern : [pattern];
    return values
      .map(Number)
      .filter(value => Number.isFinite(value) && value >= 0)
      .map(value => Math.min(800, value));
  }

  async function performVibration(pattern, {
    platform,
    haptics,
    deviceHaptics,
    browserVibrate
  } = {}) {
    const validPattern = normalizePattern(pattern);
    if (!validPattern.length) throw new Error('Motif de vibration invalide.');

    if (platform === 'android') {
      if (!deviceHaptics?.vibrate) {
        throw new Error('Le module Android de vibration est absent de cette version.');
      }
      await deviceHaptics.vibrate({ pattern: validPattern });
      return;
    }

    if (platform === 'ios' && haptics?.vibrate) {
      for (let index = 0; index < validPattern.length; index++) {
        const duration = validPattern[index];
        if (index % 2) await new Promise(resolve => setTimeout(resolve, duration));
        else if (duration) await haptics.vibrate({ duration });
      }
      return;
    }

    if (typeof browserVibrate === 'function' && browserVibrate(validPattern) !== false) return;
    throw new Error('Vibration indisponible. Vérifie les réglages de vibration du téléphone.');
  }

  return { normalizePattern, performVibration };
});
