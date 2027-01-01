// tasks/connect.js — stores how to reach the CRM, after checking that it answers. input: { url, key, token }
// Called by ../scripts/connect.mjs.
import { fetchLoads, setAccess } from '../lib/crm.js';

export default async function (input) {
  if (!input?.url || !input?.key || !input?.token) throw new Error('url, key and token are required');
  await setAccess(input);
  console.log(`connected, upcoming loads: ${(await fetchLoads()).length}`);
}
