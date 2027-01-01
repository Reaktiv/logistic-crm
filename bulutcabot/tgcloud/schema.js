import { table, integer, text, index, uniqueIndex } from 'sdk/db';

// Every chat that pressed /start. `active` goes false on /stop or when the bot is blocked.
export const subscribers = table('subscribers', {
  chatId:    integer('chat_id').primaryKey(),
  name:      text('name').notNull(),
  active:    integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(), // unix seconds
});

// One row per reminder per chat, so nothing is sent twice. The pickup time is part of the key:
// when a load is moved to another time, its reminders start over.
export const deliveries = table('deliveries', {
  id:       integer('id').primaryKey({ autoIncrement: true }),
  loadId:   text('load_id').notNull(),
  pickupAt: integer('pickup_at').notNull(),
  minutes:  integer('minutes').notNull(),
  chatId:   integer('chat_id').notNull(),
  sentAt:   integer('sent_at').notNull(),
}, (t) => ({
  onceIdx: uniqueIndex('uidx_deliveries_once').on(t.loadId, t.pickupAt, t.minutes, t.chatId),
  sentIdx: index('idx_deliveries_sent').on(t.sentAt),
}));
