// What the bot remembers besides its tables: reminder times and the latest copy of the CRM's loads.
import { kv } from 'sdk';
import { DEFAULT_MINUTES } from './reminders.js';

const MINUTES_KEY = 'settings:reminder_minutes';
const LOADS_KEY = 'crm:upcoming_loads';

export const now = () => Math.floor(Date.now() / 1000);

export async function getMinutes() {
  return (await kv.get(MINUTES_KEY, { consistent: true })) ?? DEFAULT_MINUTES;
}

export async function setMinutes(list) {
  await kv.set(MINUTES_KEY, list);
}

/** { syncedAt, loads: [...] } or null when the CRM has never been read. */
export const getSnapshot = () => kv.get(LOADS_KEY, { consistent: true });
export const setSnapshot = (loads) => kv.set(LOADS_KEY, { syncedAt: now(), loads });
