// handlers/message.js — runs on each `message` update (private chats and groups).
// Typing is only needed for /start; everything else happens in callback_query.js.
import { homeScreen, sendScreen, timesScreen } from '../lib/screens.js';
import { subscribe, unsubscribe } from '../lib/subscribers.js';

// "/start@some_bot extra" -> "start"; null when the text is not a command.
function command(message) {
  const m = /^\/([a-z0-9_]+)(@\w+)?(\s|$)/i.exec(message.text ?? '');
  return m ? m[1].toLowerCase() : null;
}

export default async function (message) {
  const { chat } = message;
  const cmd = command(message);
  if (cmd === 'settings') return sendScreen(chat.id, await timesScreen());
  if (cmd === 'start') await subscribe(chat);
  else if (cmd === 'stop') await unsubscribe(chat.id);
  else if (chat.type !== 'private') return; // stay quiet in groups
  return sendScreen(chat.id, await homeScreen(chat.id));
}
