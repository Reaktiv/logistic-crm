"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const SIZE = 232;
const OUTER = 94;
const INNER = 60;
const two = (n: number) => String(n).padStart(2, "0");

// 24-hour dial: 1-12 on the outer ring, 13-00 inside, each under its 12-hour twin.
const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, turn: (h % 12) / 12, radius: h >= 1 && h <= 12 ? OUTER : INNER }));
const MINUTES = Array.from({ length: 12 }, (_, i) => ({ value: i * 5, turn: i / 12, radius: OUTER }));

const position = (turn: number, radius: number) => ({
  x: SIZE / 2 + radius * Math.sin(turn * 2 * Math.PI),
  y: SIZE / 2 - radius * Math.cos(turn * 2 * Math.PI),
});

/** Clock face: choose the hour, then the minutes. `value` is "HH:MM" or "". */
export function ClockPicker({ value, onChange, onDone }: { value: string; onChange: (time: string) => void; onDone: () => void }) {
  const [mode, setMode] = useState<"hour" | "minute">("hour");
  const hour = value ? Number(value.slice(0, 2)) : null;
  const minute = value ? Number(value.slice(3, 5)) : null;
  const set = (h: number, m: number) => onChange(`${two(h)}:${two(m)}`);

  const marks = mode === "hour" ? HOURS : MINUTES;
  const current = mode === "hour" ? hour : minute;
  // the hand also points between the numbers (e.g. minute 47)
  const hand =
    current === null
      ? null
      : mode === "hour"
        ? position((current % 12) / 12, current >= 1 && current <= 12 ? OUTER : INNER)
        : position(current / 60, OUTER);

  const nudge = (by: number) => {
    const total = ((hour ?? 0) * 60 + (minute ?? 0) + by + 1440) % 1440;
    set(Math.floor(total / 60), total % 60);
  };
  const digit = (on: boolean) =>
    cn("rounded-lg px-2 py-0.5 text-3xl font-semibold tabular-nums", on ? "bg-sky-100 text-[#0b5394]" : "text-neutral-500 hover:bg-neutral-100");
  const small = "rounded-full bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-[#0b5394] hover:bg-sky-100";

  return (
    <div data-testid="clock" className="flex flex-col items-center gap-2.5">
      <div className="flex items-center gap-1">
        <button type="button" className={digit(mode === "hour")} aria-label="Choose hour" onClick={() => setMode("hour")}>
          {hour === null ? "--" : two(hour)}
        </button>
        <span className="text-3xl font-semibold text-neutral-400">:</span>
        <button type="button" className={digit(mode === "minute")} aria-label="Choose minutes" onClick={() => setMode("minute")}>
          {minute === null ? "--" : two(minute)}
        </button>
      </div>

      <div className="relative rounded-full bg-neutral-100" style={{ width: SIZE, height: SIZE }}>
        <svg className="pointer-events-none absolute inset-0" width={SIZE} height={SIZE} aria-hidden>
          {hand && (
            <>
              <line x1={SIZE / 2} y1={SIZE / 2} x2={hand.x} y2={hand.y} stroke="#0b5394" strokeWidth={2} />
              <circle cx={hand.x} cy={hand.y} r={16} fill="#0b5394" />
            </>
          )}
          <circle cx={SIZE / 2} cy={SIZE / 2} r={4} fill="#0b5394" />
        </svg>
        {marks.map((m) => {
          const p = position(m.turn, m.radius);
          return (
            <button
              key={m.value}
              type="button"
              aria-label={mode === "hour" ? `${two(m.value)} hours` : `${two(m.value)} minutes`}
              aria-pressed={m.value === current}
              style={{ left: p.x - 16, top: p.y - 16 }}
              className={cn(
                "absolute grid size-8 place-items-center rounded-full tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
                m.radius === INNER ? "text-xs text-neutral-500" : "text-sm font-medium text-neutral-800",
                m.value === current ? "font-bold text-white" : "hover:bg-sky-200",
              )}
              onClick={() => {
                if (mode === "hour") {
                  set(m.value, minute ?? 0);
                  setMode("minute");
                } else {
                  set(hour ?? 0, m.value);
                  onDone();
                }
              }}
            >
              {two(m.value)}
            </button>
          );
        })}
      </div>

      <div className="flex w-full items-center justify-between border-t pt-2.5">
        <button type="button" className={small} onClick={() => nudge(-1)}>−1 min</button>
        <button type="button" className={small} onClick={() => nudge(1)}>+1 min</button>
        <button type="button" className="rounded-full bg-[#0b5394] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0a4880]" onClick={onDone}>
          OK
        </button>
      </div>
    </div>
  );
}
