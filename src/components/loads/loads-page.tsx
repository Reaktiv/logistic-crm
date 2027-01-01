"use client";

import { CompanyTagById, companyTint } from "@/components/company-tag";
import { Fragment, memo, useMemo, useState } from "react";
import { NativeSelect } from "@/components/native-select";
import { ensureWeekLoaded } from "@/lib/data";
import { formatShortInTz, formatWeek, money, number } from "@/lib/format";
import { clashingIds } from "@/lib/overlap";
import { byOrder, cellKey, openLoadSheet, useApp } from "@/lib/store";
import { LOAD_STATUSES, LOAD_STATUS_STYLE, loadCounts, type Load, type LoadStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_LABEL = Object.fromEntries(LOAD_STATUSES.map((s) => [s.value, s.label])) as Record<LoadStatus, string>;

export function LoadsPage() {
  const loads = useApp((s) => s.loads);
  const drivers = useApp((s) => s.drivers);
  const companies = useApp((s) => s.companies);
  const dispatchers = useApp((s) => s.dispatchers);
  const weeks = useApp((s) => s.weeks);
  const loadsFrom = useApp((s) => s.loadsFrom);

  const [week, setWeek] = useState("");
  const [dispatcherId, setDispatcherId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [status, setStatus] = useState<LoadStatus | "">("");

  // times that clash with another load of the same driver are marked red
  const clashes = useMemo(() => clashingIds(loads), [loads]);

  const groups = useMemo(() => {
    const byWeek = new Map<string, Load[]>();
    for (const l of Object.values(loads)) {
      if (week ? l.week_start !== week : l.week_start < loadsFrom) continue;
      if (dispatcherId && l.dispatcher_id !== dispatcherId) continue;
      if (driverId && l.driver_id !== driverId) continue;
      if (companyId && l.company_id !== companyId) continue;
      if (status && l.status !== status) continue;
      const list = byWeek.get(l.week_start);
      if (list) list.push(l);
      else byWeek.set(l.week_start, [l]);
    }
    return [...byWeek.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1)) // newest week first
      .map(([weekStart, list]) => {
        list.sort((a, b) => Date.parse(a.pickup_at) - Date.parse(b.pickup_at) || a.load_id.localeCompare(b.load_id));
        // totals: cancelled / rejected / removed loads never count
        const counted = list.filter((l) => loadCounts(l.status));
        const miles = counted.reduce((sum, l) => sum + l.miles, 0);
        const gross = counted.reduce((sum, l) => sum + l.rate, 0);
        // row numbers restart at 1 every week; loads that do not count are not numbered, so the last number = the load count
        let n = 0;
        const rows = list.map((l) => ({ id: l.id, no: loadCounts(l.status) ? ++n : null }));
        return { weekStart, rows, count: counted.length, miles, gross, rpm: miles > 0 ? gross / miles : 0 };
      });
  }, [loads, week, loadsFrom, dispatcherId, driverId, companyId, status]);

  return (
    <div className="p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <NativeSelect
          aria-label="Week"
          className="w-48"
          value={week}
          onChange={(e) => {
            setWeek(e.target.value);
            void ensureWeekLoaded(e.target.value);
          }}
        >
          <option value="">Recent weeks</option>
          {weeks.map((w) => (
            <option key={w} value={w}>
              {formatWeek(w)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Dispatcher filter" className="w-40 max-md:w-auto max-md:min-w-[8.5rem] max-md:flex-1" value={dispatcherId} onChange={(e) => setDispatcherId(e.target.value)}>
          <option value="">All dispatchers</option>
          {Object.values(dispatchers).sort(byOrder).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Driver filter" className="w-48" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
          <option value="">All drivers</option>
          {Object.values(drivers).sort((a, b) => a.name.localeCompare(b.name)).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </NativeSelect>
        {/* company and status filters show their colours, in the list and once chosen */}
        <NativeSelect
          aria-label="Company filter"
          className={cn("color-select w-40 max-md:w-auto max-md:min-w-[8.5rem] max-md:flex-1", companyId && "font-medium")}
          style={companyTint(companies[companyId]?.color)}
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
        >
          <option value="" className="border-neutral-300 bg-white font-normal text-neutral-900">All companies</option>
          {Object.values(companies).sort(byOrder).map((c) => (
            <option key={c.id} value={c.id} className="border-neutral-300 bg-white text-neutral-900" style={companyTint(c.color)}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Status filter"
          className={cn("color-select w-36", status && "font-medium", status && LOAD_STATUS_STYLE[status])}
          value={status}
          onChange={(e) => setStatus(e.target.value as LoadStatus | "")}
        >
          <option value="" className="border-neutral-300 bg-white font-normal text-neutral-900">All statuses</option>
          {LOAD_STATUSES.map((s) => (
            <option key={s.value} value={s.value} className={LOAD_STATUS_STYLE[s.value]}>{s.label}</option>
          ))}
        </NativeSelect>
      </div>

      <div className="overflow-x-auto">
        <table className="grid-table cards" data-testid="loads">
          <thead>
            <tr>
              <th data-col="no" className="num w-0">#</th>
              <th data-col="id">Load ID</th>
              <th data-col="pu_date">PU date</th>
              <th data-col="pu_location">PU location</th>
              <th data-col="do_date">DO date</th>
              <th data-col="do_location">DO location</th>
              <th data-col="miles" className="num">Miles</th>
              <th data-col="driver">Driver</th>
              <th data-col="rate" className="num">Rate</th>
              <th data-col="rpm" className="num">$/mile</th>
              <th data-col="dispatcher">Dispatcher</th>
              <th data-col="company">Company</th>
              <th data-col="status">Status</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.weekStart}>
                <tr className="week-bar" data-week={g.weekStart}>
                  <td colSpan={13}>{formatWeek(g.weekStart)}</td>
                </tr>
                {g.rows.map((r) => (
                  <LoadRow key={r.id} id={r.id} no={r.no} badPickup={clashes.pickup.has(r.id)} badDropoff={clashes.dropoff.has(r.id)} />
                ))}
                <tr className="week-foot" data-week-foot={g.weekStart}>
                  <td colSpan={6}>
                    {g.count} {g.count === 1 ? "load" : "loads"}
                  </td>
                  <td className="num" data-label="miles">{number(g.miles)}</td>
                  <td />
                  <td className="num" data-label="gross">{money(g.gross)}</td>
                  <td className="num" data-label="avg $/mile">{money(g.rpm)}</td>
                  <td colSpan={3} className="font-normal! text-neutral-500 max-md:hidden">avg $/mile · cancelled, rejected, removed excluded</td>
                </tr>
              </Fragment>
            ))}
            {groups.length === 0 && (
              <tr>
                <td colSpan={13} className="py-6! text-center! text-neutral-500">
                  No loads match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A cell that shows another screen's in-progress value (edit dialog open elsewhere). */
function LiveCell({
  loadId,
  field,
  col,
  className,
  children,
  format,
}: {
  loadId: string;
  field: string;
  /** hook for the phone card layout */
  col?: string;
  className?: string;
  children: React.ReactNode;
  format?: (v: string) => string;
}) {
  const remote = useApp((s) => s.remote[cellKey("loads", loadId, field)]);
  return (
    <td
      className={className}
      data-col={col}
      {...(remote ? { "data-remote": "", style: { "--remote-color": remote.color } as React.CSSProperties } : {})}
    >
      {remote ? (format ? format(remote.value) : remote.value) : children}
    </td>
  );
}

const CLASH = { "data-clash": "", title: "Overlaps with another load of this driver. Open the load and correct the time." };

const LoadRow = memo(function LoadRow({ id, no, badPickup, badDropoff }: { id: string; no: number | null; badPickup: boolean; badDropoff: boolean }) {
  const l = useApp((s) => s.loads[id]);
  const driver = useApp((s) => s.drivers[l?.driver_id ?? ""]?.name ?? "");
  const dispatcher = useApp((s) => s.dispatchers[l?.dispatcher_id ?? ""]?.name ?? "");
  if (!l) return null;
  const muted = !loadCounts(l.status) || l.status === "tonu";
  const asMoney = (v: string) => (Number.isFinite(Number(v)) && v !== "" ? money(Number(v)) : v);

  return (
    <tr className={cn("clickable", muted && "muted")} data-load={l.load_id} onClick={() => openLoadSheet(id)}>
      <td data-col="no" className="num text-neutral-500">{no ?? "–"}</td>
      <LiveCell loadId={id} field="load_id" col="id" className="font-medium">{l.load_id}</LiveCell>
      <td data-col="pu_date" {...(badPickup ? CLASH : {})}>{formatShortInTz(l.pickup_at, l.pickup_tz)}</td>
      <LiveCell loadId={id} field="pickup_location" col="pu_location">{l.pickup_location}</LiveCell>
      <td data-col="do_date" {...(badDropoff ? CLASH : {})}>{formatShortInTz(l.dropoff_at, l.dropoff_tz)}</td>
      <LiveCell loadId={id} field="dropoff_location" col="do_location">{l.dropoff_location}</LiveCell>
      <LiveCell loadId={id} field="miles" col="miles" className="num">{number(l.miles)}</LiveCell>
      <td data-col="driver">{driver}</td>
      <LiveCell loadId={id} field="rate" col="rate" className={cn("num", !loadCounts(l.status) && "strike")} format={asMoney}>
        {money(l.rate)}
      </LiveCell>
      <td data-col="rpm" className="num">{money(l.rpm)}</td>
      <td data-col="dispatcher">{dispatcher}</td>
      <td data-col="company"><CompanyTagById id={l.company_id} /></td>
      <td data-col="status">
        <span className={cn("rounded border px-1.5 py-0.5 text-xs font-medium", LOAD_STATUS_STYLE[l.status])}>{STATUS_LABEL[l.status]}</span>
      </td>
    </tr>
  );
});
