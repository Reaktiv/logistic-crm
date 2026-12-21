// Data layer: initial snapshot, in-place patches from Realtime, optimistic writes.
// Rows live in the zustand store keyed by id, so one event re-renders one row.
import { toast } from "sonner";
import { getSupabase } from "@/lib/supabase/client";
import { addDays } from "@/lib/format";
import { omit, useApp } from "@/lib/store";
import type { Company, Dispatcher, Driver, DriverRow, Load, Settings } from "@/lib/types";

const RECENT_WEEKS = 8;
const PAGE = 1000;

export type DbChange = {
  table: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  record: Record<string, unknown> | null;
  old_record: Record<string, unknown> | null;
};

const index = <T extends { id: string }>(rows: T[]) => Object.fromEntries(rows.map((r) => [r.id, r]));

async function fetchLoads(from: string, extraWeeks: string[]): Promise<Load[]> {
  const sb = getSupabase();
  const out: Load[] = [];
  for (let page = 0; ; page++) {
    let q = sb.from("loads").select("*").order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    q = extraWeeks.length
      ? q.or(`week_start.gte.${from},week_start.in.(${extraWeeks.join(",")})`)
      : q.gte("week_start", from);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...data);
    if (data.length < PAGE) return out;
  }
}

// ---------------------------------------------------------------------------
// Snapshot (first load, reconnect, tab wake-up)
// ---------------------------------------------------------------------------
let syncing: Promise<void> | null = null;
let queued: DbChange[] | null = null;

/** Fetch everything visible once. Realtime events that arrive meanwhile are replayed after. */
export function resync(): Promise<void> {
  if (syncing) return syncing;
  queued = [];
  syncing = (async () => {
    try {
      const sb = getSupabase();
      const [settings, week, companies, dispatchers, drivers, weeks, statuses] = await Promise.all([
        sb.from("settings").select("*").eq("id", 1).single(),
        sb.rpc("current_week_start"),
        sb.from("companies").select("*"),
        sb.from("dispatchers").select("*"),
        sb.from("v_driver_board").select("*"),
        sb.from("v_dispatcher_week").select("week_start"),
        sb.from("driver_statuses").select("*"),
      ]);
      const failed = [settings, week, companies, dispatchers, drivers, weeks, statuses].find((r) => r.error);
      if (failed?.error) throw failed.error;

      const weekStart = week.data as string;
      const loadsFrom = addDays(weekStart, -7 * (RECENT_WEEKS - 1));
      const extraWeeks = useApp.getState().extraWeeks.filter((w) => w < loadsFrom);
      const loads = await fetchLoads(loadsFrom, extraWeeks);

      useApp.setState({
        ready: true,
        settings: settings.data as Settings,
        weekStart,
        companies: index(companies.data as Company[]),
        statuses: index(statuses.data ?? []),
        dispatchers: index(dispatchers.data as Dispatcher[]),
        drivers: index(drivers.data as unknown as Driver[]),
        loads: index(loads),
        loadsFrom,
        extraWeeks,
        weeks: mergeWeeks((weeks.data ?? []).map((w) => w.week_start as string), weekStart),
        remote: {},
      });
    } finally {
      const replay = queued ?? [];
      queued = null;
      syncing = null;
      replay.forEach(applyDbChange);
    }
  })();
  return syncing;
}

function mergeWeeks(list: string[], current: string) {
  return [...new Set([...list, current])].filter(Boolean).sort().reverse();
}

/** Load one older week on demand (week picker). */
export async function ensureWeekLoaded(week: string) {
  const s = useApp.getState();
  if (!week || week >= s.loadsFrom || s.extraWeeks.includes(week)) return;
  const sb = getSupabase();
  const { data, error } = await sb.from("loads").select("*").eq("week_start", week).limit(5000);
  if (error) {
    toast.error(`Could not load week: ${error.message}`);
    return;
  }
  useApp.setState((st) => ({
    extraWeeks: [...st.extraWeeks, week],
    loads: { ...st.loads, ...index(data) },
  }));
}

// ---------------------------------------------------------------------------
// Realtime: patch exactly one row in place
// ---------------------------------------------------------------------------
const newer = (a: unknown, b: unknown) =>
  typeof a === "string" && typeof b === "string" && Date.parse(a) < Date.parse(b);

export function applyDbChange(change: DbChange) {
  if (queued) {
    queued.push(change);
    return;
  }
  const { table, operation, record, old_record } = change;
  const id = ((record ?? old_record)?.id ?? "") as string;
  const s = useApp.getState();

  const upsert = <K extends "companies" | "dispatchers" | "loads" | "statuses">(key: K) => {
    if (operation === "DELETE") {
      useApp.setState({ [key]: omit(s[key] as Record<string, unknown>, id) } as never);
      return;
    }
    const prev = (s[key] as Record<string, { updated_at: string }>)[id];
    if (prev && newer(record!.updated_at, prev.updated_at)) return; // stale event
    useApp.setState({ [key]: { ...s[key], [id]: record } } as never);
  };

  switch (table) {
    case "drivers": {
      if (operation === "DELETE") {
        useApp.setState({ drivers: omit(s.drivers, id) });
        return;
      }
      const prev = s.drivers[id];
      if (prev && newer(record!.updated_at, prev.updated_at)) return;
      const row = { ...(record as DriverRow), current_week_gross: prev?.current_week_gross ?? 0 };
      useApp.setState({ drivers: { ...s.drivers, [id]: row }, remote: dropCommitted(s.remote, "drivers", id, record!) });
      if (!prev) refreshGross([id]);
      return;
    }
    case "driver_statuses":
      upsert("statuses");
      return;
    case "loads": {
      upsert("loads");
      const st = useApp.getState();
      if (operation !== "DELETE") {
        const week = record!.week_start as string;
        const patch: Record<string, unknown> = { remote: dropCommitted(st.remote, "loads", id, record!) };
        if (!st.weeks.includes(week)) patch.weeks = mergeWeeks([...st.weeks, week], st.weekStart);
        useApp.setState(patch as never);
      }
      refreshGross([record?.driver_id as string, old_record?.driver_id as string]);
      notifyLoadsChanged();
      return;
    }
    case "companies":
      upsert("companies");
      return;
    case "dispatchers":
      upsert("dispatchers");
      notifyLoadsChanged();
      return;
    case "settings": {
      const tzChanged = record && s.settings && record.business_tz !== s.settings.business_tz;
      if (record) useApp.setState({ settings: record as Settings });
      if (tzChanged) void resync(); // weeks moved: take a fresh snapshot
      return;
    }
  }
}

/** Once a typed value is committed, the "someone is typing" overlay for it is no longer needed. */
function dropCommitted(
  remote: ReturnType<typeof useApp.getState>["remote"],
  table: string,
  id: string,
  record: Record<string, unknown>,
) {
  const prefix = `${table}:${id}:`;
  let out = remote;
  for (const key in remote) {
    if (!key.startsWith(prefix)) continue;
    const field = key.slice(prefix.length);
    if (String(record[field] ?? "") === remote[key].value) {
      if (out === remote) out = { ...remote };
      delete out[key];
    }
  }
  return out;
}

// "Current" (week gross) is computed by the database view; after a load change we
// re-read only the affected drivers' number.
const grossQueue = new Set<string>();
let grossTimer: ReturnType<typeof setTimeout> | null = null;

function refreshGross(ids: (string | undefined | null)[]) {
  ids.forEach((id) => id && grossQueue.add(id));
  if (grossTimer || !grossQueue.size) return;
  grossTimer = setTimeout(async () => {
    grossTimer = null;
    const batch = [...grossQueue];
    grossQueue.clear();
    const { data } = await getSupabase().from("v_driver_board").select("id,current_week_gross").in("id", batch);
    if (!data) return;
    useApp.setState((st) => {
      const drivers = { ...st.drivers };
      for (const row of data) {
        const d = drivers[row.id as string];
        if (d && d.current_week_gross !== row.current_week_gross) {
          drivers[row.id as string] = { ...d, current_week_gross: Number(row.current_week_gross ?? 0) };
        }
      }
      return { drivers };
    });
  }, 15);
}

// Pages with database-side aggregates (Dispatchers) subscribe to this to refetch them.
const loadListeners = new Set<() => void>();
export function onLoadsChanged(fn: () => void) {
  loadListeners.add(fn);
  return () => void loadListeners.delete(fn);
}
function notifyLoadsChanged() {
  loadListeners.forEach((fn) => fn());
}

// ---------------------------------------------------------------------------
// Optimistic writes
// ---------------------------------------------------------------------------
export type DriverPatch = Partial<
  Pick<
    DriverRow,
    "status" | "prebook" | "current_location" | "pu_location" | "home_by" | "home_location" | "notes"
  >
>;

/** The editor sees the change instantly; on failure it is rolled back with a toast. */
export async function updateDriver(id: string, patch: DriverPatch) {
  const before = useApp.getState().drivers[id];
  if (!before) return;
  patchDriverLocal(id, patch);
  const { error } = await getSupabase().from("drivers").update(patch).eq("id", id);
  if (error) {
    const rollback: Record<string, unknown> = {};
    const current = useApp.getState().drivers[id] as Record<string, unknown> | undefined;
    for (const k in patch) {
      // only undo fields that still hold our failed value
      if (current && current[k] === (patch as Record<string, unknown>)[k]) {
        rollback[k] = (before as Record<string, unknown>)[k];
      }
    }
    patchDriverLocal(id, rollback);
    toast.error(`Not saved: ${error.message}`);
  }
}

export async function setDriverReady(id: string, readyLocal: string | null, tz: string) {
  const { data, error } = await getSupabase().rpc("set_driver_ready", {
    p_driver_id: id,
    // null = unknown ("let us know")
    p_ready_local: readyLocal as string,
    p_ready_tz: tz,
  });
  if (error) {
    toast.error(`Not saved: ${error.message}`);
    return false;
  }
  if (data) patchDriverLocal(id, { ready_at: data.ready_at, ready_tz: data.ready_tz });
  return true;
}

function patchDriverLocal(id: string, patch: Partial<Driver>) {
  useApp.setState((st) =>
    st.drivers[id] ? { drivers: { ...st.drivers, [id]: { ...st.drivers[id], ...patch } } } : st,
  );
}
