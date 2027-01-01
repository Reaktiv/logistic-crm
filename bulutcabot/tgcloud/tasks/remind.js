// tasks/remind.js — every minute (see tgcloud.jsonc): tell every subscriber about pickups that are close.
// By hand: npx tgcloud run tasks/remind
import { api, db } from 'sdk';
import { and, eq, lt } from 'sdk/db';
import { deliveries, subscribers } from '../schema.js';
import { dueReminder, minutesToShow } from '../lib/reminders.js';
import { fetchLoads } from '../lib/crm.js';
import { getMinutes, getSnapshot, now, setSnapshot } from '../lib/store.js';
import { reminderText } from '../lib/texts.js';

const KEEP_SECONDS = 7 * 86400;

async function deliver(chatId, load, minutes) {
  // claim first: if two runs overlap, only one of them gets the row
  const claim = await db.insert(deliveries)
    .values({ loadId: load.id, pickupAt: load.pickup_at, minutes, chatId, sentAt: now() })
    .onConflictDoNothing()
    .returning({ id: deliveries.id });
  if (!claim.length) return false;
  try {
    await api.sendMessage({
      chat_id: chatId, parse_mode: 'HTML',
      text: reminderText(load, minutesToShow(load.pickup_at, minutes, now())),
    });
    return true;
  } catch (e) {
    console.warn(`chat ${chatId}: ${e.description ?? e.message}`);
    if (e.code === 403) {
      await db.update(subscribers).set({ active: false }).where(eq(subscribers.chatId, chatId)).run(); // blocked the bot
    } else if (e.code !== 400) {
      await db.delete(deliveries).where(eq(deliveries.id, claim[0].id)).run(); // temporary: next minute tries again
    }
    return false;
  }
}

/** The CRM's loads now; when it does not answer, the copy from the last time it did. */
async function currentLoads() {
  try {
    const loads = await fetchLoads();
    await setSnapshot(loads);
    return loads;
  } catch (e) {
    console.warn(`CRM not reached, using the last copy: ${e.message}`);
    return (await getSnapshot())?.loads ?? [];
  }
}

export default async function () {
  const minutesList = await getMinutes();
  const loads = await currentLoads();
  const chats = await db.select().from(subscribers).where(eq(subscribers.active, true)).all();
  let sent = 0;
  for (const load of loads) {
    const minutes = dueReminder(load.pickup_at, minutesList, now());
    if (minutes === null) continue;
    for (const chat of chats) if (await deliver(chat.chatId, load, minutes)) sent++;
  }
  await db.delete(deliveries).where(and(lt(deliveries.sentAt, now() - KEEP_SECONDS))).run();
  console.log(`loads ${loads.length}, subscribers ${chats.length}, sent ${sent}`);
}
