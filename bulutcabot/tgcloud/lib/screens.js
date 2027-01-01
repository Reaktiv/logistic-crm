// The bot's menu: one message whose text and inline buttons change from screen to screen.
import { api, db } from 'sdk';
import { eq } from 'sdk/db';
import { subscribers } from '../schema.js';
import { PRESET_MINUTES, clampMinutes, formatMinutes } from './reminders.js';
import { getMinutes, getSnapshot, now } from './store.js';
import { TIMES_TEXT, customText, homeText } from './texts.js';

const button = (text, callback_data) => ({ text, callback_data });
const rowsOf = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export async function homeScreen(chatId) {
  const chat = await db.select().from(subscribers).where(eq(subscribers.chatId, chatId)).get();
  const active = !!chat?.active;
  return {
    text: homeText({ active, minutes: await getMinutes(), snapshot: await getSnapshot(), now: now() }),
    keyboard: [
      [active ? button("🔕 Eslatmalarni o'chirish", 'off') : button('🔔 Eslatmalarni yoqish', 'on')],
      [button('⚙️ Eslatma vaqtlari', 'times'), button('🔄 Yangilash', 'home')],
    ],
  };
}

export async function timesScreen(minutes) {
  const on = minutes ?? (await getMinutes());
  const all = [...new Set([...PRESET_MINUTES, ...on])].sort((a, b) => a - b);
  return {
    text: TIMES_TEXT,
    keyboard: [
      ...rowsOf(all.map((m) => button(`${on.includes(m) ? '✅' : '▫️'} ${formatMinutes(m)}`, `toggle:${m}`)), 2),
      [button('🕒 Boshqa vaqt', 'custom:25'), button('↩️ Standart', 'reset')],
      [button('⬅️ Orqaga', 'home')],
    ],
  };
}

export function customScreen(value) {
  const n = clampMinutes(value);
  const step = (d) => button(d > 0 ? `+${d}` : `−${-d}`, `custom:${clampMinutes(n + d)}`);
  return {
    text: customText(n),
    keyboard: [
      [step(-60), step(-10), step(-5), step(-1)],
      [step(60), step(10), step(5), step(1)],
      [button(`➕ ${formatMinutes(n)} qo'shish`, `add:${n}`)],
      [button('⬅️ Orqaga', 'times')],
    ],
  };
}

const params = ({ text, keyboard }) => ({ text, parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } });

export const sendScreen = (chatId, screen) => api.sendMessage({ chat_id: chatId, ...params(screen) });

export async function showScreen(message, screen) {
  try {
    await api.editMessageText({ chat_id: message.chat.id, message_id: message.message_id, ...params(screen) });
  } catch (e) {
    // pressing a button that changes nothing
    if (!String(e.description).includes('not modified')) throw e;
  }
}
