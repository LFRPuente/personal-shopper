// The time zone the whole system uses for calendar days. It comes from Settings
// (server-wide); until it loads, and if it is ever invalid, America/Matamoros is used.
export const DEFAULT_APP_TIME_ZONE = 'America/Matamoros';

let currentTimeZone = DEFAULT_APP_TIME_ZONE;
const listeners = new Set();

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function getAppTimeZone() {
  return currentTimeZone;
}

export function setAppTimeZone(timeZone) {
  const next = isValidTimeZone(timeZone) ? timeZone : DEFAULT_APP_TIME_ZONE;
  if (next !== currentTimeZone) {
    currentTimeZone = next;
    listeners.forEach((listener) => listener(next));
  }
  return currentTimeZone;
}

export function subscribeAppTimeZone(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Today (or the given moment) as YYYY-MM-DD on the system's calendar.
export function getAppDate(now = new Date(), timeZone = currentTimeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// "GMT-6" style offset of a zone right now, for showing next to each option.
export function getTimeZoneOffsetLabel(timeZone, now = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(now).find(({ type }) => type === 'timeZoneName');
    return part ? part.value.replace('GMT', 'UTC') : '';
  } catch {
    return '';
  }
}
