"use client";

import { useSyncExternalStore } from "react";
import { TIMEZONES, UZB_ZONE, ZONE_COLOR } from "@/lib/types";

// One shared 1-second tick for all clocks.
function subscribe(cb: () => void) {
  const t = setInterval(cb, 1000);
  return () => clearInterval(t);
}
const snapshot = () => Math.floor(Date.now() / 1000);
const serverSnapshot = () => 0; // rendered empty on the server, filled in the browser

const formatters = new Map<string, Intl.DateTimeFormat>();
function clock(sec: number, tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      weekday: "short",
      timeZoneName: "short",
    });
    formatters.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(sec * 1000)).map((x) => [x.type, x.value]));
  return { day: p.weekday, time: `${p.hour}:${p.minute}`, seconds: p.second, zone: p.timeZoneName };
}

// Like a map of the US: Pacific on the left, then Mountain, Central, Eastern (each one hour later).
// Tashkent comes last, after the US zones: the office's own time, for comparison.
const ZONES_WEST_TO_EAST: { label: string; value: string }[] = [...[...TIMEZONES].reverse(), { label: "UZB", value: UZB_ZONE }];

/** Bar above every page (see AppShell): current time in the four US zones the dispatchers work with, plus Uzbekistan (24-hour clock). */
export function ZoneClocks() {
  const sec = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  return (
    <div className="flex shrink-0 items-stretch justify-center gap-1.5 border-b bg-white px-3 py-2 max-md:grid max-md:grid-cols-5 max-md:px-2 max-md:py-1.5" data-testid="zone-clocks" aria-label="Current time in US time zones and Uzbekistan">
      {ZONES_WEST_TO_EAST.map((z) => {
        const c = sec ? clock(sec, z.value) : null;
        return (
          <div
            key={z.value}
            title={z.value}
            className="flex items-baseline justify-center gap-1.5 rounded-md px-2 py-1 text-neutral-900 max-md:flex-col max-md:items-center max-md:gap-0 max-md:px-1 max-md:py-0.5 max-md:leading-tight md:min-w-[6.75rem]"
            style={{ backgroundColor: ZONE_COLOR[z.value] }}
          >
            {/* EST in winter, EDT in summer: the label follows the real zone name. Tashkent has no short name ("GMT+5"), so it keeps its label. */}
            <span className="text-[11px] font-bold">{z.value === UZB_ZONE ? z.label : (c?.zone ?? z.label)}</span>
            <span className="text-sm font-bold tabular-nums">
              {c?.time ?? "--:--"}
              <span className="text-[11px] font-medium opacity-75 max-md:hidden">:{c?.seconds ?? "--"}</span>
            </span>
            <span className="text-[11px] font-medium opacity-80 max-md:hidden">{c?.day ?? ""}</span>
          </div>
        );
      })}
    </div>
  );
}
