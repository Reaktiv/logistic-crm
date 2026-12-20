"use client";

import { useEffect, useMemo, useState } from "react";
import { NativeSelect } from "@/components/native-select";
import { onLoadsChanged } from "@/lib/data";
import { formatWeek, money, number } from "@/lib/format";
import { useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase/client";
import type { DispatcherWeek } from "@/lib/types";

/** Per week: each dispatcher's loads, miles, gross and commission (numbers come from v_dispatcher_week). */
export function DispatchersPage() {
  const weeks = useApp((s) => s.weeks);
  const currentWeek = useApp((s) => s.weekStart);
  const dispatchers = useApp((s) => s.dispatchers);
  const [picked, setPicked] = useState("");
  const week = picked || currentWeek;
  const [rows, setRows] = useState<DispatcherWeek[]>([]);

  useEffect(() => {
    if (!week) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = async () => {
      const { data } = await getSupabase().from("v_dispatcher_week").select("*").eq("week_start", week);
      if (!cancelled && data) setRows(data);
    };
    void load();
    // any load / dispatcher change on any screen: re-read this small aggregate
    const off = onLoadsChanged(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 120);
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      off();
    };
  }, [week]);

  const table = useMemo(() => {
    const byId = new Map(rows.filter((r) => r.week_start === week).map((r) => [r.dispatcher_id, r]));
    const list = Object.values(dispatchers)
      .filter((d) => d.is_active || byId.has(d.id))
      .map((d) => {
        const r = byId.get(d.id);
        return {
          id: d.id,
          name: d.name,
          pct: d.commission_pct,
          loads: r?.load_count ?? 0,
          miles: r?.total_miles ?? 0,
          gross: r?.gross ?? 0,
          commission: r?.commission ?? 0,
        };
      })
      .sort((a, b) => b.gross - a.gross || a.name.localeCompare(b.name));
    const total = list.reduce(
      (t, r) => ({ loads: t.loads + r.loads, miles: t.miles + r.miles, gross: t.gross + r.gross, commission: t.commission + r.commission }),
      { loads: 0, miles: 0, gross: 0, commission: 0 },
    );
    return { list, total };
  }, [rows, dispatchers, week]);

  return (
    <div className="max-w-3xl p-3">
      <div className="mb-2 flex items-center gap-2 text-sm">
        <NativeSelect aria-label="Week" className="w-72" value={week} onChange={(e) => setPicked(e.target.value)}>
          {weeks.map((w) => (
            <option key={w} value={w}>
              {formatWeek(w)}, {w.slice(0, 4)}
              {w === currentWeek ? " (this week)" : ""}
            </option>
          ))}
        </NativeSelect>
      </div>
      <table className="grid-table" data-testid="dispatchers">
        <thead>
          <tr>
            <th>Dispatcher</th>
            <th className="num">Loads</th>
            <th className="num">Miles</th>
            <th className="num">Gross</th>
            <th className="num">Commission</th>
          </tr>
        </thead>
        <tbody>
          {table.list.map((r) => (
            <tr key={r.id} data-dispatcher={r.name}>
              <td className="font-medium">
                {r.name} <span className="font-normal text-neutral-400">{r.pct}%</span>
              </td>
              <td className="num">{r.loads}</td>
              <td className="num">{number(r.miles)}</td>
              <td className="num">{money(r.gross)}</td>
              <td className="num">{money(r.commission)}</td>
            </tr>
          ))}
          <tr className="week-foot">
            <td>Total</td>
            <td className="num">{table.total.loads}</td>
            <td className="num">{number(table.total.miles)}</td>
            <td className="num">{money(table.total.gross)}</td>
            <td className="num">{money(table.total.commission)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-neutral-500">
        Cancelled loads are excluded. Commission uses the % saved on each load when it was booked.
      </p>
    </div>
  );
}
