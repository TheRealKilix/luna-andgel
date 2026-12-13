'use strict';

function normalizeRelayUrl(value) {
  const url = new URL(value);
  if (!['https:', 'wss:'].includes(url.protocol)) {
    throw new TypeError('Relay URL must use HTTPS or WSS.');
  }
  const pathname = url.pathname.replace(/\/+$/, '') || '/api/ws';
  return url.origin + pathname;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = normalizeRelayUrl;
}
if (typeof window !== 'undefined') {
  window.normalizeRelayUrl = normalizeRelayUrl;
}
