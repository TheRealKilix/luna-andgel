'use strict';

function normalizeRelayUrl(value) {
  const url = new URL(value);
  if (!['https:', 'wss:'].includes(url.protocol)) {
    throw new TypeError('Relay URL must use HTTPS or WSS.');
  }
  const pathname = url.pathname.replace(/\/+$/, '') || '/api/ws';
  return url.origin + pathname;
}

function resolveRelayUrl(stored, fallback, resetStored = false) {
  const defaultUrl = normalizeRelayUrl(fallback);
  if (resetStored || typeof stored !== 'string' || !stored.trim()) return defaultUrl;
  try {
    return normalizeRelayUrl(stored);
  } catch {
    return defaultUrl;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = normalizeRelayUrl;
  module.exports.resolveRelayUrl = resolveRelayUrl;
}
if (typeof window !== 'undefined') {
  window.normalizeRelayUrl = normalizeRelayUrl;
  window.resolveRelayUrl = resolveRelayUrl;
}
