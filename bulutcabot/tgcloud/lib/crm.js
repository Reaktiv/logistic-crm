// Reads the upcoming booked loads from the CRM's Supabase project.
// Access is set once with scripts/connect.mjs: the public key plus a token that opens only this one function.
import { fetch, kv } from 'sdk';
import { pickupTimes } from './pickupTime.js';

const ACCESS_KEY = 'crm:access';

export const setAccess = ({ url, key, token }) => kv.set(ACCESS_KEY, { url, key, token });

export async function fetchLoads() {
  const access = await kv.get(ACCESS_KEY, { consistent: true });
  if (!access) throw new Error('CRM access is not set: run scripts/connect.mjs');
  const res = await fetch(`${access.url}/rest/v1/rpc/bot_upcoming_loads`, {
    method: 'POST',
    headers: { apikey: access.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: access.token }),
  });
  if (!res.ok) throw new Error(`CRM answered ${res.status}`);
  const loads = await res.json();
  return loads.map((l) => ({ ...l, ...pickupTimes(l.pickup_at * 1000) }));
}
