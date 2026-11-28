const DEFAULT_MONITOR_URL =
  'https://ais-pre-f2nkxh4jwzzwsvw3iinwko-159566478505.europe-west3.run.app';
const DEFAULT_SERVICE_ID = 'voxelbench';
const SESSION_KEY_PREFIX = 'synlabs_wake_beacon_sent_';

let wakeSentInMemory = false;

function resolveHitEndpoint(): string {
  const configured = (import.meta.env.VITE_MONITOR_URL || DEFAULT_MONITOR_URL)
    .trim()
    .replace(/\/+$/, '');
  return configured.endsWith('/api/hit') ? configured : `${configured}/api/hit`;
}

function resolveServiceId(): string {
  const configured = (import.meta.env.VITE_MONITOR_SERVICE_ID || DEFAULT_SERVICE_ID).trim();
  return configured || DEFAULT_SERVICE_ID;
}

export function sendWakeBeacon(): void {
  if (typeof window === 'undefined' || wakeSentInMemory) return;

  const serviceId = resolveServiceId();
  const sessionKey = `${SESSION_KEY_PREFIX}${serviceId}`;

  try {
    if (window.sessionStorage.getItem(sessionKey) === '1') {
      wakeSentInMemory = true;
      return;
    }
    window.sessionStorage.setItem(sessionKey, '1');
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  wakeSentInMemory = true;

  const endpoint = resolveHitEndpoint();
  const payload = JSON.stringify({ id: serviceId, event: 'wake' });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const queued = navigator.sendBeacon(
        endpoint,
        new Blob([payload], { type: 'text/plain;charset=UTF-8' })
      );
      if (queued) return;
    }
  } catch {
    // Fall back to keepalive fetch
  }

  try {
    if (typeof fetch === 'function') {
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Never fail app execution on telemetry errors
  }
}
