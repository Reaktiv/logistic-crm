"use client";

import { Fragment, memo, useMemo } from "react";
import { CurrentCell, HomeCell, PrebookCell, ReadyCell, StatusCell, TextCell, UpdatedCell } from "@/components/board/cells";
import { dateInTz, formatLongDate, money } from "@/lib/format";
import { byOrder, sortedStatuses, useApp } from "@/lib/store";
import type { Driver } from "@/lib/types";

// Column widths (px) — same proportions as the Google Sheet.
const COLS = { driver: 156, status: 100, pu: 122, prebook: 68, current: 126, ready: 166, gross: 76, required: 76, notes: 148, home: 116, updated: 66 };
const COL_COUNT = Object.keys(COLS).length;
const MIN_WIDTH = Object.values(COLS).reduce((a, b) => a + b, 0);

export function Board() {
  const drivers = useApp((s) => s.drivers);
  const companies = useApp((s) => s.companies);
  const statusMap = useApp((s) => s.statuses);
  const statusList = useMemo(() => sortedStatuses(statusMap), [statusMap]);
  const loads = useApp((s) => s.loads);
  const now = useApp((s) => s.now);
  const tz = useApp((s) => s.settings?.business_tz ?? "America/New_York");

  const view = useMemo(() => {
    // order and "counts as ready" come from Settings -> Statuses
    const STATUS_RANK: Record<string, number> = Object.fromEntries(statusList.map((st, i) => [st.key, i]));
    const readyKeys = new Set(statusList.filter((st) => st.is_ready).map((st) => st.key));

    const visible = Object.values(drivers).filter((d) => d.is_active && companies[d.company_id]?.is_active !== false);

    const counts: Record<string, number> = Object.fromEntries(statusList.map((s) => [s.key, 0]));
    let gross = 0;
    let required = 0;
    let readyCount = 0;
    for (const d of visible) {
      counts[d.status] = (counts[d.status] ?? 0) + 1;
      if (readyKeys.has(d.status)) readyCount++;
      gross += d.current_week_gross;
      required += d.weekly_target;
    }

    // inside a company: by status in the order of the status list (Ready first, Home last), then the usual order
    // Drivers with the same status are then ordered by what happens next for them:
    //   On the way -> drop-off time of the load they are hauling (soonest first)
    //   Covered    -> pickup time of their next booked load (soonest first)
    // A driver without such a load goes after the ones that have it. Other statuses keep the usual order.
    const nextDropoff: Record<string, number> = {};
    const nextPickup: Record<string, number> = {};
    for (const l of Object.values(loads)) {
      if (l.status === "in_transit") {
        nextDropoff[l.driver_id] = Math.min(nextDropoff[l.driver_id] ?? Infinity, Date.parse(l.dropoff_at));
      } else if (l.status === "booked") {
        nextPickup[l.driver_id] = Math.min(nextPickup[l.driver_id] ?? Infinity, Date.parse(l.pickup_at));
      }
    }
    const sortTime = (d: Driver) =>
      d.status === "on_the_way" ? (nextDropoff[d.id] ?? Infinity) : d.status === "covered" ? (nextPickup[d.id] ?? Infinity) : 0;
    const cmpTime = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1); // safe with Infinity
    const byStatus = (a: Driver, b: Driver) =>
      (STATUS_RANK[a.status] ?? 999) - (STATUS_RANK[b.status] ?? 999) || cmpTime(sortTime(a), sortTime(b)) || byOrder(a, b);
    const groups = Object.values(companies)
      .sort(byOrder)
      .map((c) => ({ company: c, ids: visible.filter((d) => d.company_id === c.id).sort(byStatus).map((d) => d.id) }))
      .filter((g) => g.ids.length);

    return { groups, counts, readyCount, gross, required, total: visible.length, companyCount: groups.length };
  }, [drivers, companies, loads, statusList]);

  const capacity = view.required > 0 ? `${Math.round((view.gross / view.required) * 100)}%` : "—";

  return (
    <div className="p-3">
      <div className="overflow-x-auto">
        <table className="sheet" style={{ width: "100%", minWidth: MIN_WIDTH }} data-testid="board">
          <colgroup>
            <col style={{ width: COLS.driver }} />
            <col style={{ width: COLS.status }} />
            <col style={{ width: COLS.pu }} />
            <col style={{ width: COLS.prebook }} />
            <col style={{ width: COLS.current }} />
            <col style={{ width: COLS.ready }} />
            <col style={{ width: COLS.gross }} />
            <col style={{ width: COLS.required }} />
            <col style={{ width: COLS.notes }} />
            <col style={{ width: COLS.home }} />
            <col style={{ width: COLS.updated }} />
          </colgroup>
          <thead>
            <tr className="band">
              <td colSpan={2} />
              <td colSpan={2}>Ready (today) trucks</td>
              <td>Company</td>
              <td />
              <td colSpan={2}>Capacity</td>
              <td colSpan={3}>Trucks by status</td>
            </tr>
            <tr className="band">
              <td colSpan={2} style={{ textAlign: "left", paddingLeft: 8 }} data-testid="today">
                Today: {formatLongDate(dateInTz(now, tz))}
              </td>
              <td colSpan={2} data-testid="ready-count">{view.readyCount}</td>
              <td>{view.companyCount}</td>
              <td />
              <td colSpan={2} title={`${money(view.gross)} of ${money(view.required)}`} data-testid="capacity">{capacity}</td>
              <td colSpan={3} style={{ fontSize: 11.5, whiteSpace: "normal", lineHeight: 1.15 }}>
                {statusList
                  .filter((s) => !s.is_ready)
                  .map((s) => `${s.name}: ${view.counts[s.key] ?? 0}`.replace(/ /g, "\u00a0"))
                  .join(" · ")}
              </td>
            </tr>
            <tr className="head">
              <th>Driver</th>
              <th>Status</th>
              <th>PU location</th>
              <th>Prebook</th>
              <th>Current Location</th>
              <th>Ready time</th>
              <th>Current</th>
              <th>Required</th>
              <th>Notes</th>
              <th>Home by</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {view.groups.map((g) => (
              <Fragment key={g.company.id}>
                <tr className="section">
                  <td>{g.company.name}</td>
                  <td colSpan={COL_COUNT - 1} />
                </tr>
                {g.ids.map((id) => (
                  <DriverRow key={id} id={id} />
                ))}
              </Fragment>
            ))}
            {view.total === 0 && (
              <tr>
                <td colSpan={COL_COUNT} style={{ fontWeight: 400, height: 40, color: "#666" }}>
                  No active drivers. Add them in Settings → Drivers.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** One driver. Every cell subscribes to its own field, so an incoming event re-renders one cell. */
const DriverRow = memo(function DriverRow({ id }: { id: string }) {
  const name = useApp((s) => s.drivers[id]?.name ?? "");
  const isTeam = useApp((s) => s.drivers[id]?.is_team ?? false);
  const phone = useApp((s) => s.drivers[id]?.phone ?? "");
  const required = useApp((s) => s.drivers[id]?.weekly_target ?? 0);

  return (
    <tr data-driver={name} data-driver-id={id}>
      <td data-col="driver" title={phone}>
        {name}
        {isTeam && (
          <span className="ml-1.5 rounded-sm bg-neutral-800 px-1 py-px align-middle text-[9px] font-bold tracking-wide text-white">
            TEAM
          </span>
        )}
      </td>
      <StatusCell driverId={id} />
      <TextCell driverId={id} field="pu_location" />
      <PrebookCell driverId={id} />
      <TextCell driverId={id} field="current_location" />
      <ReadyCell driverId={id} />
      <CurrentCell driverId={id} />
      <td data-field="required" data-col="required">{money(required)}</td>
      <TextCell driverId={id} field="notes" className="notes" />
      <HomeCell driverId={id} />
      <UpdatedCell driverId={id} />
    </tr>
  );
});
