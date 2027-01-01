import type { Load } from "@/lib/types";

type Times = Pick<Load, "id" | "driver_id" | "status" | "pickup_at" | "dropoff_at">;

/** Booked or being hauled: the driver is busy with it. Same rule as loads_no_overlap() in the database. */
export const isOpen = (l: Pick<Load, "status">) => l.status === "booked" || l.status === "in_transit";

/**
 * Loads of the same driver that clash with a trip from `start` to `end` (ms; NaN = not entered yet):
 * `before` is still running at the pickup, `after` is picked up before the drop-off.
 */
export function findClashes<T extends Times>(loads: Iterable<T>, driverId: string, excludeId: string | null, start: number, end: number) {
  let before: T | undefined;
  let after: T | undefined;
  for (const l of loads) {
    if (l.driver_id !== driverId || l.id === excludeId || !isOpen(l)) continue;
    const from = Date.parse(l.pickup_at);
    const to = Date.parse(l.dropoff_at);
    if (from <= start && to > start && (!before || to > Date.parse(before.dropoff_at))) before = l;
    if (from > start && from < end && (!after || from < Date.parse(after.pickup_at))) after = l;
  }
  return { before, after };
}

/** Ids of all unfinished loads whose pickup / drop-off clashes with another load of the same driver. */
export function clashingIds(loads: Record<string, Times>) {
  const pickup = new Set<string>();
  const dropoff = new Set<string>();
  const byDriver = new Map<string, Times[]>();
  for (const l of Object.values(loads)) {
    if (isOpen(l)) byDriver.set(l.driver_id, [...(byDriver.get(l.driver_id) ?? []), l]);
  }
  for (const list of byDriver.values()) {
    if (list.length < 2) continue;
    for (const l of list) {
      const { before, after } = findClashes(list, l.driver_id, l.id, Date.parse(l.pickup_at), Date.parse(l.dropoff_at));
      if (before) pickup.add(l.id);
      if (after) dropoff.add(l.id);
    }
  }
  return { pickup, dropoff };
}
