// Counts requests in progress so the app can show a discreet "Actualizando…" everywhere.
let active = 0;
const listeners = new Set();

const notify = () => listeners.forEach((listener) => listener(active));

export function beginApiActivity() {
  active += 1;
  notify();
}

export function endApiActivity() {
  active = Math.max(0, active - 1);
  notify();
}

export function getApiActivity() {
  return active;
}

export function subscribeApiActivity(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Wraps a request so it is counted while it runs.
export async function trackApiActivity(work) {
  beginApiActivity();
  try {
    return await work();
  } finally {
    endApiActivity();
  }
}
