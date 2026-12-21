import { create } from "zustand";
import type { Company, Dispatcher, Driver, Load, Settings, DriverStatusDef } from "@/lib/types";

/** A value someone on another screen is typing right now (not saved yet). */
export type RemoteEdit = { value: string; clientId: string; color: string };

export type ConnectionState = "connecting" | "live" | "reconnecting";

export type AppState = {
  ready: boolean;
  connection: ConnectionState;
  /** Number of open screens (browser tabs) connected right now. */
  screens: number;
  /** Ticks every 30s so relative times / stale rows refresh. */
  now: number;
  settings: Settings | null;
  /** Sunday of the current business week (from the database). */
  weekStart: string;
  companies: Record<string, Company>;
  /** Board statuses by id (Settings -> Statuses). */
  statuses: Record<string, DriverStatusDef>;
  dispatchers: Record<string, Dispatcher>;
  drivers: Record<string, Driver>;
  loads: Record<string, Load>;
  /** Loads are in memory for every week >= loadsFrom, plus the weeks in extraWeeks. */
  loadsFrom: string;
  extraWeeks: string[];
  /** Every week that has loads (for the week pickers). */
  weeks: string[];
  /** cellKey -> in-progress value typed on another screen. */
  remote: Record<string, RemoteEdit>;
  /** cellKey -> color of another screen focused on that cell. */
  focus: Record<string, string>;
  /** Add / edit load side sheet. */
  loadSheet: { open: boolean; loadId: string | null; session: number };
};

export const useApp = create<AppState>(() => ({
  ready: false,
  connection: "connecting",
  screens: 1,
  now: 0, // set on the client when the app starts
  settings: null,
  weekStart: "",
  companies: {},
  statuses: {},
  dispatchers: {},
  drivers: {},
  loads: {},
  loadsFrom: "",
  extraWeeks: [],
  weeks: [],
  remote: {},
  focus: {},
  loadSheet: { open: false, loadId: null, session: 0 },
}));

export const cellKey = (table: string, rowId: string, field: string) => `${table}:${rowId}:${field}`;

export function openLoadSheet(loadId: string | null = null) {
  // a new session number gives the form a fresh state every time it opens
  useApp.setState((s) => ({ loadSheet: { open: true, loadId, session: s.loadSheet.session + 1 } }));
}
export function closeLoadSheet() {
  useApp.setState((s) => ({ loadSheet: { ...s.loadSheet, open: false } }));
}

/** Copy of a keyed map without one key. */
export function omit<T>(map: Record<string, T>, key: string): Record<string, T> {
  const copy = { ...map };
  delete copy[key];
  return copy;
}

export const byOrder = <T extends { sort_order: number; name: string }>(a: T, b: T) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name);

/** Board statuses in their Settings order. */
export function sortedStatuses(statuses: Record<string, DriverStatusDef>): DriverStatusDef[] {
  return Object.values(statuses).sort(byOrder);
}
