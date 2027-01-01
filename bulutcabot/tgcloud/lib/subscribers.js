import { db } from 'sdk';
import { eq } from 'sdk/db';
import { subscribers } from '../schema.js';
import { now } from './store.js';

export async function subscribe(chat) {
  const name = chat.title ?? [chat.first_name, chat.last_name].filter(Boolean).join(' ');
  await db.insert(subscribers)
    .values({ chatId: chat.id, name, active: true, createdAt: now() })
    .onConflictDoUpdate({ target: subscribers.chatId, set: { name, active: true } })
    .run();
}

export const unsubscribe = (chatId) =>
  db.update(subscribers).set({ active: false }).where(eq(subscribers.chatId, chatId)).run();
