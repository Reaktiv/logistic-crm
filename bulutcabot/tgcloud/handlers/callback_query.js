// handlers/callback_query.js — every button of the menu. Data: "<action>" or "<action>:<minutes>".
import { api } from 'sdk';
import { DEFAULT_MINUTES, MAX_REMINDERS, clampMinutes, toggleMinutes } from '../lib/reminders.js';
import { customScreen, homeScreen, showScreen, timesScreen } from '../lib/screens.js';
import { getMinutes, setMinutes } from '../lib/store.js';
import { subscribe, unsubscribe } from '../lib/subscribers.js';

const FULL = `Eng ko'pi ${MAX_REMINDERS} ta vaqt bo'ladi. Avval bittasini o'chiring.`;

/** Does what the button says; returns the screen to show and, optionally, a pop-up. */
async function press(action, value, chat) {
  switch (action) {
    case 'on':
      await subscribe(chat);
      return { screen: await homeScreen(chat.id), notice: '🔔 Yoqildi' };
    case 'off':
      await unsubscribe(chat.id);
      return { screen: await homeScreen(chat.id), notice: "🔕 O'chirildi" };
    case 'home':
      return { screen: await homeScreen(chat.id) };
    case 'custom':
      return { screen: customScreen(value) };
    case 'toggle':
    case 'add': {
      const n = clampMinutes(value);
      const list = await getMinutes();
      if (action === 'add' && list.includes(n)) return { screen: await timesScreen(list), notice: 'Bu vaqt allaqachon bor' };
      if (!list.includes(n) && list.length >= MAX_REMINDERS) return { screen: await timesScreen(list), notice: FULL, alert: true };
      const next = toggleMinutes(list, n);
      await setMinutes(next);
      return { screen: await timesScreen(next) };
    }
    case 'reset':
      await setMinutes(DEFAULT_MINUTES);
      return { screen: await timesScreen(DEFAULT_MINUTES), notice: 'Standart vaqtlar qaytarildi' };
    default: // 'times', and buttons of older messages
      return { screen: await timesScreen() };
  }
}

export default async function (query) {
  let result = {};
  try {
    if (query.message) {
      const [action, value] = (query.data ?? '').split(':');
      result = await press(action, value, query.message.chat);
      await showScreen(query.message, result.screen);
    }
  } finally {
    // always answer, or the button keeps spinning
    await api.answerCallbackQuery({ callback_query_id: query.id, text: result.notice, show_alert: !!result.alert });
  }
}
