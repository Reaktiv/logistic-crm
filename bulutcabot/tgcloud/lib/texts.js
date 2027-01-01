// Everything the bot says, in one place.
import { formatMinutes } from './reminders.js';

// Everything else is behind inline buttons.
export const COMMANDS = [{ command: 'start', description: 'Menyu' }];

const esc = (s) => String(s ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function syncLine(snapshot, now) {
  if (!snapshot) return '⚠️ CRM hali ulanmagan: yuklar kelmagan.';
  const age = Math.floor((now - snapshot.syncedAt) / 60);
  return age > 5
    ? `⚠️ CRM bilan aloqa yo'q: yuklar ${formatMinutes(age)} oldin yangilangan.`
    : `✅ CRM ulangan, yaqin yuklar: ${snapshot.loads.length} ta.`;
}

export function homeText({ active, minutes, snapshot, now }) {
  const times = minutes.length ? minutes.map((m) => `• ${formatMinutes(m)} qolganda`).join('\n') : '• vaqt tanlanmagan';
  return [
    '🚚 <b>Update Board</b>',
    '',
    active ? '🔔 Eslatmalar shu chatda <b>yoqilgan</b>' : "🔕 Eslatmalar shu chatda <b>o'chirilgan</b>",
    '',
    "Pickup'ga:",
    times,
    '',
    syncLine(snapshot, now),
  ].join('\n');
}

export const TIMES_TEXT =
  "⚙️ <b>Eslatma vaqtlari</b> (hamma uchun umumiy)\n\nPickup'ga qancha qolganda xabar kelsin? Bosib yoqing yoki o'chiring.";

export const customText = (n) =>
  `🕒 <b>Boshqa vaqt</b>\n\nPickup'ga <b>${formatMinutes(n)}</b> qolganda.\n\nTugmalar bilan vaqtni to'g'rilang, keyin qo'shing.`;

export function reminderText(load, minutes) {
  return [
    `⏰ <b>Pickup'ga ${formatMinutes(minutes)} qoldi</b>`,
    '',
    `📦 Load: <b>${esc(load.load_id)}</b>`,
    `👤 Driver: <b>${esc(load.driver)}</b>`,
    `🎧 Dispatcher: ${esc(load.dispatcher)}`,
    `📍 Pickup: ${esc(load.pickup)}`,
    `🕒 ${esc(load.pickup_time)}`,
    `🏁 Drop-off: ${esc(load.dropoff)}`,
  ].join('\n');
}
