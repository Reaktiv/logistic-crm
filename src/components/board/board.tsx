"use client";

import { Fragment, memo, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/native-select";
import { CurrentCell, HomeCell, PrebookCell, ReadyCell, StatusCell, TextCell, UpdatedCell } from "@/components/board/cells";
import { ZoneClocks } from "@/components/board/zone-clocks";
import { dateInTz, formatLongDate, money } from "@/lib/format";
import { byOrder, sortedStatuses, useApp } from "@/lib/store";
import { statusPillStyle, type Driver } from "@/lib/types";
import { cn } from "@/lib/utils";
import { companyTint } from "@/components/company-tag";

const STALE_MS = 12 * 60 * 60 * 1000;
const QUEUE_DEFAULT_HOURS = 24;

// Column widths (px) — same proportions as the Google Sheet.
const COLS = { driver: 156, status: 100, pu: 122, prebook: 68, current: 126, ready: 166, gross: 76, required: 76, notes: 148, home: 116, updated: 66 };
const QUEUE_COMPANY_COL = 110;


export function Board() {
  const drivers = useApp((s) => s.drivers);
  const companies = useApp((s) => s.companies);
  const dispatchers = useApp((s) => s.dispatchers);
  const statusMap = useApp((s) => s.statuses);
  const statusList = useMemo(() => sortedStatuses(statusMap), [statusMap]);
  const loads = useApp((s) => s.loads);
  const now = useApp((s) => s.now);
  const tz = useApp((s) => s.settings?.business_tz ?? "America/New_York");

  const [companyId, setCompanyId] = useState("");
  const [status, setStatus] = useState("");
  const [dispatcherId, setDispatcherId] = useState("");
  const [withinHours, setWithinHours] = useState("");
  const [queue, setQueue] = useState(false);

  const view = useMemo(() => {
    // order and "counts as ready" come from Settings -> Statuses
    const STATUS_RANK: Record<string, number> = Object.fromEntries(statusList.map((st, i) => [st.key, i]));
    const readyKeys = new Set(statusList.filter((st) => st.is_ready).map((st) => st.key));
    const hours = Number(withinHours);
    const limit = withinHours && hours >= 0 ? now + hours * 3_600_000 : null;
    const queueLimit = limit ?? now + QUEUE_DEFAULT_HOURS * 3_600_000;
    const readyBy = (d: Driver, until: number) => d.ready_at != null && Date.parse(d.ready_at) <= until;

    const visible = Object.values(drivers).filter(
      (d) =>
        d.is_active &&
        companies[d.company_id]?.is_active !== false &&
        (!companyId || d.company_id === companyId) &&
        (!status || d.status === status) &&
        (!dispatcherId || d.dispatcher_id === dispatcherId) &&
        (queue
          ? readyKeys.has(d.status) || ((d.status === "on_the_way" || d.status === "covered") && readyBy(d, queueLimit))
          : limit === null || readyBy(d, limit)),
    );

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
    const groups = queue
      ? []
      : Object.values(companies)
          .sort(byOrder)
          .map((c) => ({ company: c, ids: visible.filter((d) => d.company_id === c.id).sort(byStatus).map((d) => d.id) }))
          .filter((g) => g.ids.length);

    const queueIds = queue
      ? [...visible]
          .sort(
            (a, b) =>
              (a.ready_at ? Date.parse(a.ready_at) : Infinity) - (b.ready_at ? Date.parse(b.ready_at) : Infinity) ||
              a.name.localeCompare(b.name),
          )
          .map((d) => d.id)
      : [];

    return { groups, queueIds, counts, readyCount, gross, required, total: visible.length, companyCount: new Set(visible.map((d) => d.company_id)).size };
  }, [drivers, companies, loads, statusList, companyId, status, dispatcherId, withinHours, queue, now]);

  const capacity = view.required > 0 ? `${Math.round((view.gross / view.required) * 100)}%` : "—";
  const colCount = queue ? 12 : 11;
  const minWidth = Object.values(COLS).reduce((a, b) => a + b, 0) + (queue ? QUEUE_COMPANY_COL : 0);

  return (
    <div className="p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        {/* every filter has its own light colour; a filter that is switched on turns stronger */}
        <NativeSelect
          aria-label="Company filter"
          className={cn(
            "color-select w-40 border-indigo-200 bg-indigo-50 text-indigo-950 max-md:w-auto max-md:min-w-[8.5rem] max-md:flex-1",
            companyId && "font-semibold",
          )}
          style={companyTint(companies[companyId]?.color)}
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
        >
          <option value="" className="border-neutral-300 bg-white font-normal text-neutral-900">All companies</option>
          {Object.values(companies).filter((c) => c.is_active).sort(byOrder).map((c) => (
            <option key={c.id} value={c.id} className="border-neutral-300 bg-white text-neutral-900" style={companyTint(c.color)}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Status filter"
          className={cn("color-select w-36 border-emerald-200 bg-emerald-50 text-emerald-950", status && "border-transparent font-semibold")}
          style={status ? statusPillStyle(statusList.find((s) => s.key === status)?.color) : undefined}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="" className="border-neutral-300 bg-white font-normal text-neutral-900">All statuses</option>
          {statusList.map((s) => (
            <option key={s.key} value={s.key} className="border-transparent" style={statusPillStyle(s.color)}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Dispatcher filter"
          className={cn(
            "w-40 border-amber-200 bg-amber-50 text-amber-950 max-md:w-auto max-md:min-w-[8.5rem] max-md:flex-1",
            dispatcherId && "border-amber-400 bg-amber-200 font-semibold",
          )}
          value={dispatcherId}
          onChange={(e) => setDispatcherId(e.target.value)}
        >
          <option value="" className="bg-white font-normal text-neutral-900">All dispatchers</option>
          {Object.values(dispatchers).filter((d) => d.is_active).sort(byOrder).map((d) => (
            <option key={d.id} value={d.id} className="bg-white font-normal text-neutral-900">{d.name}</option>
          ))}
        </NativeSelect>
        <label
          className={cn(
            "flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 pr-2.5 pl-2.5 text-sky-950",
            withinHours && "border-sky-400 bg-sky-200 font-semibold",
          )}
        >
          Ready within
          <Input
            aria-label="Ready within hours"
            className="h-6 w-12 bg-white px-1.5 text-center"
            inputMode="numeric"
            placeholder="N"
            value={withinHours}
            onChange={(e) => setWithinHours(e.target.value.replace(/[^\d]/g, ""))}
          />
          hours
        </label>
        <label
          className={cn(
            "flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-rose-950",
            queue && "border-rose-400 bg-rose-200 font-semibold",
          )}
        >
          <input type="checkbox" className="size-4 accent-rose-600" checked={queue} onChange={(e) => setQueue(e.target.checked)} />
          Ready queue
        </label>
        <ZoneClocks />
        <span className="text-xs text-neutral-500">{view.total} drivers</span>
      </div>

      <div className="overflow-x-auto">
        <table className="sheet" style={{ width: "100%", minWidth }} data-testid="board">
          <colgroup>
            <col style={{ width: COLS.driver }} />
            {queue && <col style={{ width: QUEUE_COMPANY_COL }} />}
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
              <td colSpan={queue ? 3 : 2} />
              <td colSpan={2}>Ready (today) trucks</td>
              <td>Company</td>
              <td />
              <td colSpan={2}>Capacity</td>
              <td colSpan={3}>Trucks by status</td>
            </tr>
            <tr className="band">
              <td colSpan={queue ? 3 : 2} style={{ textAlign: "left", paddingLeft: 8 }} data-testid="today">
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
              {queue && <th>Company</th>}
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
            {queue
              ? view.queueIds.map((id) => <DriverRow key={id} id={id} showCompany />)
              : view.groups.map((g) => (
                  <Fragment key={g.company.id}>
                    <tr className="section">
                      <td>{g.company.name}</td>
                      <td colSpan={colCount - 1} />
                    </tr>
                    {g.ids.map((id) => (
                      <DriverRow key={id} id={id} />
                    ))}
                  </Fragment>
                ))}
            {view.total === 0 && (
              <tr>
                <td colSpan={colCount} style={{ fontWeight: 400, height: 40, color: "#666" }}>
                  No drivers match these filters.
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
const DriverRow = memo(function DriverRow({ id, showCompany }: { id: string; showCompany?: boolean }) {
  const name = useApp((s) => s.drivers[id]?.name ?? "");
  const isTeam = useApp((s) => s.drivers[id]?.is_team ?? false);
  const phone = useApp((s) => s.drivers[id]?.phone ?? "");
  const required = useApp((s) => s.drivers[id]?.weekly_target ?? 0);
  const companyName = useApp((s) => s.companies[s.drivers[id]?.company_id ?? ""]?.name ?? "");
  const dispatcherName = useApp((s) => s.dispatchers[s.drivers[id]?.dispatcher_id ?? ""]?.name ?? "");
  const stale = useApp((s) => {
    const at = s.drivers[id]?.status_updated_at;
    return at ? s.now - Date.parse(at) > STALE_MS : false;
  });

  return (
    <tr className={stale ? "stale" : undefined} data-driver={name} data-driver-id={id}>
      <td data-col="driver" title={[dispatcherName && `Dispatcher: ${dispatcherName}`, phone].filter(Boolean).join(" · ")}>
        {name}
        {isTeam && (
          <span className="ml-1.5 rounded-sm bg-neutral-800 px-1 py-px align-middle text-[9px] font-bold tracking-wide text-white">
            TEAM
          </span>
        )}
      </td>
      {showCompany && <td data-col="company">{companyName}</td>}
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
