// Pure reminder rules (no SDK), covered by scripts/reminders.test.mjs.

export const DEFAULT_MINUTES = [90, 60, 30, 15];
// Times offered as buttons; any other one is set with the stepper.
export const PRESET_MINUTES = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240];
export const MAX_MINUTES = 24 * 60;
export const MAX_REMINDERS = 10;

/**
 * Which reminder a pickup is at right now: the smallest one already reached, or null. Times: unix seconds.
 * A load booked 40 minutes before pickup is at "60", so that one goes out at once, then 30 and 15.
 * Sending each only once is up to the caller (the deliveries table).
 */
export function dueReminder(pickupAt, minutesList, now) {
  const left = (pickupAt - now) / 60;
  if (left <= 0) return null;
  const reached = minutesList.filter((m) => left <= m);
  return reached.length ? Math.min(...reached) : null;
}

/** Minutes to show: the reminder's own number when it is on time, the real one when it is late. */
export function minutesToShow(pickupAt, minutes, now) {
  const left = (pickupAt - now) / 60;
  return minutes - left < 2 ? minutes : Math.max(1, Math.round(left));
}

/** Add the time when it is missing, remove it when it is there. Longest first. */
export function toggleMinutes(list, n) {
  const next = list.includes(n) ? list.filter((m) => m !== n) : [...list, n];
  return next.sort((a, b) => b - a);
}

/** A whole number of minutes within the allowed range. */
export const clampMinutes = (n) => Math.min(MAX_MINUTES, Math.max(1, Math.trunc(Number(n)) || 1));

/** 90 -> "1 soat 30 daqiqa" */
export function formatMinutes(n) {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h && `${h} soat`, m && `${m} daqiqa`].filter(Boolean).join(' ');
}
