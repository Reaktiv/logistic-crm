"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { CompanyTagById } from "@/components/company-tag";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ensureWeekLoaded } from "@/lib/data";
import { formatShortInTz, money } from "@/lib/format";
import { openLoadSheet, useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase/client";
import { LOAD_STATUSES, type Load } from "@/lib/types";
import { cn } from "@/lib/utils";

type Hit = Pick<
  Load,
  "id" | "load_id" | "driver_id" | "company_id" | "week_start" | "pickup_at" | "pickup_tz" | "pickup_location" | "dropoff_location" | "rate" | "status"
>;
const COLUMNS = "id, load_id, driver_id, company_id, week_start, pickup_at, pickup_tz, pickup_location, dropoff_location, rate, status";

/** Same rule as normalize_load_id() in the database: upper case, no whitespace. */
const normalize = (v: string) => v.replace(/\s/g, "").toUpperCase();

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
        <DialogContent className="top-[18%] translate-y-0 gap-3 sm:max-w-lg">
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
  const [text, setText] = useState("");
  // results remembered together with the query they belong to
  const [result, setResult] = useState<{ q: string; hits: Hit[]; error?: string } | null>(null);
  const [active, setActive] = useState(0);

  const q = normalize(text);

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
            className={cn("block w-full min-w-0 overflow-hidden rounded-md px-2 py-1.5 text-left text-sm", i === active && "bg-neutral-100")}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{h.load_id}</span>
              <span className="text-xs text-neutral-500">
                {LOAD_STATUSES.find((s) => s.value === h.status)?.label ?? h.status} · {money(h.rate)}
              </span>
            </div>
            <div className="truncate text-xs text-neutral-600">
              {drivers[h.driver_id]?.name ?? "—"} · <CompanyTagById id={h.company_id} /> · {h.pickup_location} → {h.dropoff_location} ·{" "}
              {formatShortInTz(h.pickup_at, h.pickup_tz)}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
