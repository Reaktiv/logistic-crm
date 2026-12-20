// Realtime layer (Supabase Realtime, one PRIVATE channel "crm"):
//   1. Broadcast  "cell_typing"/"cell_done" — per-keystroke, ephemeral, client -> clients
//   2. Broadcast from Database (INSERT/UPDATE/DELETE) — committed rows, db -> clients
//   3. Presence — which screens are online and which cell each one is focused on
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { applyDbChange, resync, type DbChange } from "@/lib/data";
import { cellKey, useApp, type RemoteEdit } from "@/lib/store";

const TOPIC = "crm";
const TYPING_INTERVAL_MS = 50;
const COLORS = ["#e11d48", "#7c3aed", "#0891b2", "#ea580c", "#16a34a", "#c026d3", "#ca8a04", "#2563eb"];

// Everyone shares one login, so each open tab identifies itself with a random id + color.
export const clientId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
export const clientColor = COLORS[Math.floor(Math.random() * COLORS.length)];

type TypingPayload = {
  table: string;
  row_id: string;
  field: string;
  value: string;
  user: { id: string; color: string };
};

let channel: RealtimeChannel | null = null;
let joined = false;
let started = false;
let generation = 0; // guards against overlapping start/stop (React StrictMode, fast re-login)
let myFocus: string | null = null;
let hiddenAt = 0;
let tick: ReturnType<typeof setInterval> | null = null;

export async function startRealtime() {
  if (started) return;
  started = true;
  const gen = ++generation;
  const sb = getSupabase();
  useApp.setState({ now: Date.now() });

  // First paint does not wait for the socket.
  void resync().catch(() => undefined);

  await sb.realtime.setAuth(); // private channel: join with the signed-in JWT
  if (!started || gen !== generation) return;

  channel = sb.channel(TOPIC, {
    config: { private: true, broadcast: { self: false }, presence: { key: clientId } },
  });

  channel
    .on("broadcast", { event: "INSERT" }, (m) => applyDbChange(m.payload as DbChange))
    .on("broadcast", { event: "UPDATE" }, (m) => applyDbChange(m.payload as DbChange))
    .on("broadcast", { event: "DELETE" }, (m) => applyDbChange(m.payload as DbChange))
    .on("broadcast", { event: "cell_typing" }, (m) => onTyping(m.payload as TypingPayload))
    .on("broadcast", { event: "cell_done" }, (m) => onDone(m.payload as TypingPayload))
    .on("presence", { event: "sync" }, onPresence)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        const wasDown = !joined;
        joined = true;
        useApp.setState({ connection: "live" });
        void channel?.track({ color: clientColor, focus: myFocus });
        // (Re)connected: resync the visible data once, then continue with live events.
        if (wasDown) void resync().catch(() => undefined);
      } else {
        joined = false;
        if (started) useApp.setState({ connection: "reconnecting" });
      }
    });

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("offline", onOffline);
  tick = setInterval(() => useApp.setState({ now: Date.now() }), 30_000);
}

export function stopRealtime() {
  started = false;
  generation++;
  joined = false;
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("offline", onOffline);
  if (tick) clearInterval(tick);
  if (channel) void getSupabase().removeChannel(channel);
  channel = null;
}

function onOffline() {
  useApp.setState({ connection: "reconnecting" });
}

// Tab wake-up: events may have been missed while the tab slept.
function onVisibility() {
  if (document.visibilityState === "hidden") {
    hiddenAt = Date.now();
    return;
  }
  useApp.setState({ now: Date.now() });
  if (hiddenAt && Date.now() - hiddenAt > 5_000 && joined) void resync().catch(() => undefined);
}

// --- incoming ---------------------------------------------------------------
function onTyping(p: TypingPayload) {
  const key = cellKey(p.table, p.row_id, p.field);
  const edit: RemoteEdit = { value: p.value, clientId: p.user.id, color: p.user.color };
  useApp.setState((s) => ({ remote: { ...s.remote, [key]: edit } }));
}

function onDone(p: TypingPayload) {
  const key = cellKey(p.table, p.row_id, p.field);
  useApp.setState((s) => {
    if (!s.remote[key] || s.remote[key].clientId !== p.user.id) return s;
    const { [key]: _gone, ...rest } = s.remote;
    return { remote: rest };
  });
}

function onPresence() {
  if (!channel) return;
  const state = channel.presenceState<{ color: string; focus: string | null }>();
  const online = new Set(Object.keys(state));
  const focus: Record<string, string> = {};
  for (const [id, metas] of Object.entries(state)) {
    if (id === clientId) continue;
    const meta = metas[metas.length - 1];
    if (meta?.focus) focus[meta.focus] = meta.color;
  }
  useApp.setState((s) => {
    // drop in-progress values of screens that went away
    let remote = s.remote;
    for (const key in remote) {
      if (!online.has(remote[key].clientId)) {
        if (remote === s.remote) remote = { ...s.remote };
        delete remote[key];
      }
    }
    return { screens: Math.max(1, online.size), focus, remote };
  });
}

// --- outgoing ---------------------------------------------------------------
const lastSent = new Map<string, number>();
const pending = new Map<string, { payload: TypingPayload; timer: ReturnType<typeof setTimeout> }>();

function send(event: "cell_typing" | "cell_done", payload: TypingPayload) {
  if (!channel || !joined) return;
  void channel.send({ type: "broadcast", event, payload });
}

/** Broadcast an in-progress value (every keystroke, throttled to one message per 50 ms per cell). */
export function sendTyping(table: string, rowId: string, field: string, value: string) {
  const key = cellKey(table, rowId, field);
  const payload: TypingPayload = { table, row_id: rowId, field, value, user: { id: clientId, color: clientColor } };
  const wait = (lastSent.get(key) ?? 0) + TYPING_INTERVAL_MS - Date.now();
  const queued = pending.get(key);
  if (queued) {
    queued.payload = payload; // latest value wins
    return;
  }
  if (wait <= 0) {
    lastSent.set(key, Date.now());
    send("cell_typing", payload);
    return;
  }
  const entry = {
    payload,
    timer: setTimeout(() => {
      pending.delete(key);
      lastSent.set(key, Date.now());
      send("cell_typing", entry.payload);
    }, wait),
  };
  pending.set(key, entry);
}

/** The cell was left: other screens drop the in-progress overlay. */
export function sendDone(table: string, rowId: string, field: string) {
  const key = cellKey(table, rowId, field);
  const queued = pending.get(key);
  if (queued) {
    clearTimeout(queued.timer);
    pending.delete(key);
  }
  send("cell_done", { table, row_id: rowId, field, value: "", user: { id: clientId, color: clientColor } });
}

/** Tell other screens which cell this screen is focused on (Presence). */
export function setFocus(key: string | null) {
  if (myFocus === key) return;
  myFocus = key;
  if (channel && joined) void channel.track({ color: clientColor, focus: key });
}
