"use client";

import { useEffect, useState } from "react";
import { MoveHorizontal, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ensureWeekLoaded } from "@/lib/data";
import { duration, formatDayInTz, normalizeLoadId } from "@/lib/format";
import { openLoadSheet, useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase/client";
import type { Load } from "@/lib/types";
import { cn } from "@/lib/utils";

type Hit = Pick<
  Load,
  | "id" | "load_id" | "driver_id" | "dispatcher_id" | "week_start" | "miles"
  | "pickup_at" | "pickup_tz" | "pickup_location" | "dropoff_at" | "dropoff_tz" | "dropoff_location"
>;
const COLUMNS =
  "id, load_id, driver_id, dispatcher_id, week_start, miles, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location";

/**
 * "Search load": find any load (any week) by its Load ID and open it for editing.
 * The search runs in the database, so loads older than the weeks kept in memory are found too.
 */
export function LoadSearch({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);

  // Ctrl+K / Cmd+K opens the search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {compact ? (
        <button
          type="button"
          aria-label="Search load"
          title="Search load (Ctrl+K)"
          className="grid size-8 place-items-center rounded-md text-neutral-700 hover:bg-neutral-200/60"
          onClick={() => setOpen(true)}
        >
          <Search className="size-4" />
        </button>
      ) : (
        <button
          type="button"
          title="Search load (Ctrl+K)"
          className="flex h-8 w-full items-center gap-1.5 rounded-lg border border-input bg-white px-2.5 text-sm text-neutral-600 hover:bg-neutral-100"
          onClick={() => setOpen(true)}
        >
          <Search className="size-4" /> Search load
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[18%] translate-y-0 gap-3 sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Search load</DialogTitle>
            <DialogDescription>Type a Load ID (or part of it), then pick the load to edit it.</DialogDescription>
          </DialogHeader>
          {open && <SearchBody onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SearchBody({ onDone }: { onDone: () => void }) {
  const drivers = useApp((s) => s.drivers);
  const dispatchers = useApp((s) => s.dispatchers);
  const [text, setText] = useState("");
  // results remembered together with the query they belong to
  const [result, setResult] = useState<{ q: string; hits: Hit[]; error?: string } | null>(null);
  const [active, setActive] = useState(0);

  const q = normalizeLoadId(text);

  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const { data, error } = await getSupabase()
        .from("loads")
        .select(COLUMNS)
        .ilike("load_id_norm", pattern)
        .order("pickup_at", { ascending: false })
        .limit(20);
      if (cancelled) return;
      setResult({ q, hits: (data as Hit[] | null) ?? [], error: error?.message });
      setActive(0);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  const current = q && result?.q === q ? result : null;
  const hits = current?.hits ?? [];

  async function choose(hit: Hit) {
    // older weeks are not kept in memory: fetch that week first so the form has the full row
    await ensureWeekLoaded(hit.week_start);
    if (!useApp.getState().loads[hit.id]) {
      const { data } = await getSupabase().from("loads").select("*").eq("id", hit.id).maybeSingle();
      if (data) useApp.setState((s) => ({ loads: { ...s.loads, [data.id]: data } }));
    }
    onDone();
    openLoadSheet(hit.id);
  }

  return (
    <div className="min-w-0 space-y-2">
      <Input
        autoFocus
        autoComplete="off"
        aria-label="Load ID"
        placeholder="115TB8G9H"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && hits[active]) {
            e.preventDefault();
            void choose(hits[active]);
          }
        }}
      />
      <div className="max-h-80 min-h-10 overflow-auto" data-testid="load-search-results">
        {!q && <p className="px-1 py-2 text-sm text-muted-foreground">Searches every week, not only the ones on screen.</p>}
        {q && !current && <p className="px-1 py-2 text-sm text-muted-foreground">Searching…</p>}
        {current?.error && <p className="px-1 py-2 text-sm text-red-600">{current.error}</p>}
        {current && !current.error && hits.length === 0 && (
          <p className="px-1 py-2 text-sm text-muted-foreground">No load with this ID.</p>
        )}
        {hits.map((h, i) => (
          <button
            key={h.id}
            type="button"
            data-load-hit={h.load_id}
            onMouseEnter={() => setActive(i)}
            onClick={() => void choose(h)}
            className={cn(
              "mb-1.5 block w-full min-w-0 overflow-hidden rounded-sm border border-neutral-200 bg-white px-4 py-2.5 text-left shadow-xs",
              i === active && "border-neutral-400 bg-neutral-50",
            )}
          >
            {/* one line per load: ID, stop 1 -> stop 2 with their times, distance, who hauls it */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Cell className="w-32 shrink-0" top={h.load_id} bottom="Load ID" />
              <Stop n={1} place={h.pickup_location} time={formatDayInTz(h.pickup_at, h.pickup_tz)} />
              <MoveHorizontal className="size-4 shrink-0 text-neutral-700 max-sm:hidden" aria-hidden />
              <Stop n={2} place={h.dropoff_location} time={formatDayInTz(h.dropoff_at, h.dropoff_tz)} />
              <Cell className="w-20 shrink-0" top={`${Number(h.miles).toLocaleString("en-US")} mi`} bottom={duration(h.pickup_at, h.dropoff_at)} />
              <Cell
                className="w-40 shrink-0 max-sm:w-auto"
                top={drivers[h.driver_id]?.name ?? "—"}
                bottom={dispatchers[h.dispatcher_id]?.name ?? "—"}
              />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Two lines: the value, and a small grey line under it. */
function Cell({ top, bottom, className }: { top: string; bottom: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="truncate text-[15px] leading-5 text-neutral-900" title={top}>
        {top}
      </div>
      <div className="truncate text-xs leading-4 text-neutral-500">{bottom}</div>
    </div>
  );
}

/** A numbered stop: place on top, its local time below. */
function Stop({ n, place, time }: { n: number; place: string; time: string }) {
  return (
    <div className="flex min-w-0 flex-1 basis-40 items-center gap-2.5">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#37474f] text-xs font-bold text-white">{n}</span>
      <Cell top={place} bottom={time} />
    </div>
  );
}
