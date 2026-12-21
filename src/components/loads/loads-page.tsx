"use client";

import { CompanyTagById } from "@/components/company-tag";
import { Fragment, memo, useMemo, useState } from "react";
import { NativeSelect } from "@/components/native-select";
import { ensureWeekLoaded } from "@/lib/data";
import { formatShortInTz, formatWeek, money, number } from "@/lib/format";
import { byOrder, cellKey, openLoadSheet, useApp } from "@/lib/store";
import { LOAD_STATUSES, loadCounts, type Load, type LoadStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<LoadStatus, string> = {
  booked: "bg-blue-100 text-blue-800",
  in_transit: "bg-amber-100 text-amber-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-neutral-200 text-neutral-600",
  rejected: "bg-red-100 text-red-800",
  removed: "bg-neutral-200 text-neutral-600",
  tonu: "bg-neutral-200 text-neutral-600",
};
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
        <NativeSelect aria-label="Dispatcher filter" className="w-40" value={dispatcherId} onChange={(e) => setDispatcherId(e.target.value)}>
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
        <NativeSelect aria-label="Company filter" className="w-40" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
          <option value="">All companies</option>
          {Object.values(companies).sort(byOrder).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Status filter" className="w-36" value={status} onChange={(e) => setStatus(e.target.value as LoadStatus | "")}>
          <option value="">All statuses</option>
          {LOAD_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </NativeSelect>
      </div>

      <div className="overflow-x-auto">
        <table className="grid-table" data-testid="loads">
          <thead>
            <tr>
              <th className="num w-0">#</th>
              <th>Load ID</th>
              <th>PU date</th>
              <th>PU location</th>
              <th>DO date</th>
              <th>DO location</th>
              <th className="num">Miles</th>
              <th>Driver</th>
              <th className="num">Rate</th>
              <th className="num">$/mile</th>
              <th>Dispatcher</th>
              <th>Company</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.weekStart}>
                <tr className="week-bar" data-week={g.weekStart}>
                  <td colSpan={13}>{formatWeek(g.weekStart)}</td>
                </tr>
                {g.rows.map((r) => (
                  <LoadRow key={r.id} id={r.id} no={r.no} />
                ))}
                <tr className="week-foot" data-week-foot={g.weekStart}>
                  <td colSpan={6}>
                    {g.count} {g.count === 1 ? "load" : "loads"}
                  </td>
                  <td className="num">{number(g.miles)}</td>
                  <td />
                  <td className="num">{money(g.gross)}</td>
                  <td className="num">{money(g.rpm)}</td>
                  <td colSpan={3} className="font-normal! text-neutral-500">avg $/mile · cancelled, rejected, removed excluded</td>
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
  className,
  children,
  format,
}: {
  loadId: string;
  field: string;
  className?: string;
  children: React.ReactNode;
  format?: (v: string) => string;
}) {
  const remote = useApp((s) => s.remote[cellKey("loads", loadId, field)]);
  return (
    <td
      className={className}
      {...(remote ? { "data-remote": "", style: { "--remote-color": remote.color } as React.CSSProperties } : {})}
    >
      {remote ? (format ? format(remote.value) : remote.value) : children}
    </td>
  );
}

const LoadRow = memo(function LoadRow({ id, no }: { id: string; no: number | null }) {
  const l = useApp((s) => s.loads[id]);
  const driver = useApp((s) => s.drivers[l?.driver_id ?? ""]?.name ?? "");
  const dispatcher = useApp((s) => s.dispatchers[l?.dispatcher_id ?? ""]?.name ?? "");
  if (!l) return null;
  const muted = !loadCounts(l.status) || l.status === "tonu";
  const asMoney = (v: string) => (Number.isFinite(Number(v)) && v !== "" ? money(Number(v)) : v);

  return (
    <tr className={cn("clickable", muted && "muted")} data-load={l.load_id} onClick={() => openLoadSheet(id)}>
      <td className="num text-neutral-500">{no ?? "–"}</td>
      <LiveCell loadId={id} field="load_id" className="font-medium">{l.load_id}</LiveCell>
      <td>{formatShortInTz(l.pickup_at, l.pickup_tz)}</td>
      <LiveCell loadId={id} field="pickup_location">{l.pickup_location}</LiveCell>
      <td>{formatShortInTz(l.dropoff_at, l.dropoff_tz)}</td>
      <LiveCell loadId={id} field="dropoff_location">{l.dropoff_location}</LiveCell>
      <LiveCell loadId={id} field="miles" className="num">{number(l.miles)}</LiveCell>
      <td>{driver}</td>
      <LiveCell loadId={id} field="rate" className={cn("num", !loadCounts(l.status) && "strike")} format={asMoney}>
        {money(l.rate)}
      </LiveCell>
      <td className="num">{money(l.rpm)}</td>
      <td>{dispatcher}</td>
      <td><CompanyTagById id={l.company_id} /></td>
      <td>
        <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", STATUS_STYLE[l.status])}>{STATUS_LABEL[l.status]}</span>
      </td>
    </tr>
  );
});
