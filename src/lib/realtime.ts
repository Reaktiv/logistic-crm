// Realtime layer (Supabase Realtime, one PRIVATE channel "crm"):
//   1. Broadcast  "cell_typing"/"cell_done" — per-keystroke, ephemeral, client -> clients
//   2. Broadcast from Database (INSERT/UPDATE/DELETE) — committed rows, db -> clients
//   3. Presence — which screens are online and which cell each one is focused on.
//      Realtime allows only 5 presence calls per client per 30 s, so focus changes are ALSO
//      sent as a "cell_focus" broadcast (instant); Presence follows at a slow pace and is the
//      source of truth for who is online and for screens that join later.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { applyDbChange, resync, type DbChange } from "@/lib/data";
import { cellKey, omit, useApp, type RemoteEdit } from "@/lib/store";

const TOPIC = "crm";
const TYPING_INTERVAL_MS = 50;
const PRESENCE_MIN_INTERVAL_MS = 8_000; // stays under the 5 calls / 30 s client limit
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

type FocusPayload = { key: string | null; user: { id: string; color: string } };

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
    .on("broadcast", { event: "cell_focus" }, (m) => onFocus(m.payload as FocusPayload))
    .on("presence", { event: "sync" }, onPresence)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        const wasDown = !joined;
        joined = true;
        useApp.setState({ connection: "live" });
        trackNow();
        sendFocus();
        // (Re)connected: resync the visible data once, then continue with live events.
        if (wasDown) void resync().catch(() => undefined);
      } else {
        joined = false;
        if (started) useApp.setState({ connection: "reconnecting" });
      }
    });

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  tick = setInterval(() => useApp.setState({ now: Date.now() }), 30_000);
}

export function stopRealtime() {
  started = false;
  generation++;
  joined = false;
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("offline", onOffline);
  window.removeEventListener("online", onOnline);
  if (tick) clearInterval(tick);
  if (trackTimer) clearTimeout(trackTimer);
  trackTimer = null;
  focusByClient.clear();
  heardFrom.clear();
  if (channel) void getSupabase().removeChannel(channel);
  channel = null;
}

function onOffline() {
  useApp.setState({ connection: "reconnecting" });
}

// Back online. If the socket survived, we are live again but may have missed events: resync.
// If it did not survive, Realtime rejoins by itself and the SUBSCRIBED handler does the same.
function onOnline() {
  if (!joined) return;
  useApp.setState({ connection: "live" });
  void resync().catch(() => undefined);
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
    return { remote: omit(s.remote, key) };
  });
}

// Which cell every other screen is focused on. Fed instantly by "cell_focus" broadcasts;
// Presence fills in screens we have not heard from yet and removes screens that left.
const focusByClient = new Map<string, { key: string; color: string }>();
const heardFrom = new Set<string>();

function publishFocus() {
  const focus: Record<string, string> = {};
  for (const f of focusByClient.values()) focus[f.key] = f.color;
  useApp.setState({ focus });
}

function onFocus(p: FocusPayload) {
  heardFrom.add(p.user.id);
  if (p.key) focusByClient.set(p.user.id, { key: p.key, color: p.user.color });
  else focusByClient.delete(p.user.id);
  publishFocus();
}

function onPresence() {
  if (!channel) return;
  const state = channel.presenceState<{ color: string; focus: string | null }>();
  const online = new Set(Object.keys(state));
  for (const id of [...focusByClient.keys()]) if (!online.has(id)) focusByClient.delete(id);
  for (const id of [...heardFrom]) if (!online.has(id)) heardFrom.delete(id);
  for (const [id, metas] of Object.entries(state)) {
    if (id === clientId || heardFrom.has(id)) continue;
    const meta = metas[metas.length - 1];
    if (meta?.focus) focusByClient.set(id, { key: meta.focus, color: meta.color });
    else focusByClient.delete(id);
  }
  const focus: Record<string, string> = {};
  for (const f of focusByClient.values()) focus[f.key] = f.color;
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

function send(event: "cell_typing" | "cell_done" | "cell_focus", payload: TypingPayload | FocusPayload) {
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
  sendFocus(); // instant
  scheduleTrack(); // Presence catches up within a few seconds
}

function sendFocus() {
  send("cell_focus", { key: myFocus, user: { id: clientId, color: clientColor } });
}

let lastTrack = 0;
let trackTimer: ReturnType<typeof setTimeout> | null = null;

function trackNow() {
  if (trackTimer) clearTimeout(trackTimer);
  trackTimer = null;
  if (!channel || !joined) return;
  lastTrack = Date.now();
  void channel.track({ color: clientColor, focus: myFocus });
}

function scheduleTrack() {
  if (trackTimer) return; // the pending call will send the latest focus
  trackTimer = setTimeout(trackNow, Math.max(0, lastTrack + PRESENCE_MIN_INTERVAL_MS - Date.now()));
}
