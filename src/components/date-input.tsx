"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { dateInTz } from "@/lib/format";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

// Dates are plain "YYYY-MM-DD" strings; the arithmetic is done in UTC so no timezone can shift a day.
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const partsOf = (date: string) => date.split("-").map(Number) as [number, number, number];
const addDays = (date: string, n: number) => {
  const [y, m, d] = partsOf(date);
  return iso(y, m - 1, d + n);
};
/** Same day in another month (31 Jan + 1 month = 28 Feb). */
const addMonths = (date: string, n: number) => {
  const [y, m, d] = partsOf(date);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return iso(y, m - 1 + n, Math.min(d, last));
};

const toText = (date: string) => (date ? `${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(0, 4)}` : "");

/** "12/22/2026", "1/5/2027" (also "2026-12-22" when pasted) -> "YYYY-MM-DD"; "" when it is not a real date. */
function parseDate(text: string): string {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  const other = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  const [y, m, d] = us ? [+us[3], +us[1], +us[2]] : other ? [+other[1], +other[2], +other[3]] : [0, 0, 0];
  if (y < 2000 || m < 1 || m > 12 || d < 1) return "";
  const date = iso(y, m - 1, d);
  return partsOf(date)[2] === d ? date : ""; // 02/30 does not exist
}

/** Puts the slashes in while typing at the end: "1222" -> "12/22". Deleting and editing in the middle are left alone. */
function maskDate(raw: string, previous: string): string {
  const text = raw.replace(/[^\d/-]/g, "").slice(0, 10);
  if (text.includes("-") || text.length <= previous.length || text.split("/").length > 2) return text;
  let d = text.replace(/^(\d)\//, "0$1").replace(/\/(\d)\/$/, "0$1").replace(/\D/g, "");
  if (/^[2-9]/.test(d)) d = `0${d}`; // 2..9 can only be a one-digit month
  if (/^\d\d[4-9]/.test(d)) d = `${d.slice(0, 2)}0${d.slice(2)}`;
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join("/");
}

/** Date field: type MM/DD/YYYY or pick from the calendar. Value: "YYYY-MM-DD", "" while empty or incomplete. */
export function DateInput({
  id,
  value,
  onChange,
  invalid,
  autoFocus,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null); // text being typed; null = show the value
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const text = draft ?? toText(value);
  const wrong = draft !== null && draft.length >= 10 && !parseDate(draft);

  // a half-typed date must not be saved as "no date": it stops the form instead
  const input = useRef<HTMLInputElement>(null);
  const unfinished = !!draft && !parseDate(draft);
  useEffect(() => input.current?.setCustomValidity(unfinished ? "Enter the date as MM/DD/YYYY" : ""), [unfinished]);

  const finishTyping = () => {
    if (draft === null) return;
    // "1/5/27" -> 2027
    const date = parseDate(draft) || parseDate(draft.replace(/^(\d{1,2}\/\d{1,2}\/)(\d{2})$/, (_, md, yy) => `${md}20${yy}`));
    if (date || !draft) {
      setDraft(null);
      if (date !== value) onChange(date);
    }
  };

  return (
    <div ref={box} className="relative min-w-0">
      <Input
        ref={input}
        id={id}
        autoFocus={autoFocus}
        autoComplete="off"
        inputMode="numeric"
        placeholder="MM/DD/YYYY"
        className="pr-8 tabular-nums max-md:px-2 max-md:pr-7"
        value={text}
        aria-invalid={invalid || wrong || undefined}
        onChange={(e) => {
          const next = maskDate(e.target.value, text);
          setDraft(next);
          onChange(parseDate(next));
        }}
        onBlur={finishTyping}
        onKeyDown={(e) => e.key === "Enter" && finishTyping()}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label="Open calendar"
              className="absolute inset-y-0 right-0 grid w-8 place-items-center rounded-r-lg text-neutral-500 outline-none hover:text-[#0b5394] focus-visible:text-[#0b5394] max-md:w-7"
            />
          }
        >
          <CalendarDays className="size-4" />
        </PopoverTrigger>
        <PopoverContent anchor={box} align="start" className="w-[17.5rem] gap-0 rounded-xl p-3 font-sans">
          {open && (
            <Calendar
              value={value}
              onPick={(date) => {
                setDraft(null);
                onChange(date);
                setOpen(false);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

const navButton = "grid size-8 place-items-center rounded-full text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900";

function Calendar({ value, onPick }: { value: string; onPick: (date: string) => void }) {
  const today = useApp((s) => dateInTz(s.now || Date.now(), s.settings?.business_tz ?? "America/New_York"));
  const [cursor, setCursor] = useState(value || today); // the day the keyboard is on; its month is shown
  const [view, setView] = useState<"days" | "months">("days");
  const days = useRef<HTMLDivElement>(null);
  const [year, month] = partsOf(cursor);

  // the arrow keys move from day to day
  const focusDay = useRef(true);
  useEffect(() => {
    if (view === "days" && focusDay.current) days.current?.querySelector<HTMLElement>("[data-cursor]")?.focus();
    focusDay.current = false;
  }, [cursor, view]);

  const first = iso(year, month - 1, 1);
  const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const step = (n: number) => setCursor((c) => addMonths(c, view === "days" ? n : n * 12));

  return (
    <div data-testid="calendar">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={navButton} aria-label={view === "days" ? "Previous month" : "Previous year"} onClick={() => step(-1)}>
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          className="rounded-full px-3 py-1 text-sm font-semibold text-neutral-900 hover:bg-neutral-100"
          title="Choose a month"
          onClick={() => setView((v) => (v === "days" ? "months" : "days"))}
        >
          {view === "days" ? `${MONTHS[month - 1]} ${year}` : year}
        </button>
        <button type="button" className={navButton} aria-label={view === "days" ? "Next month" : "Next year"} onClick={() => step(1)}>
          <ChevronRight className="size-4" />
        </button>
      </div>

      {view === "months" ? (
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {MONTHS.map((name, i) => (
            <button
              key={name}
              type="button"
              className={cn("rounded-lg py-3 text-sm font-medium hover:bg-sky-100", i === month - 1 && "bg-[#0b5394] text-white hover:bg-[#0b5394]")}
              onClick={() => {
                setCursor((c) => addMonths(c, i + 1 - month));
                setView("days");
              }}
            >
              {name.slice(0, 3)}
            </button>
          ))}
        </div>
      ) : (
        <div
          ref={days}
          className="grid grid-cols-7 justify-items-center gap-y-0.5"
          onKeyDown={(e) => {
            const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
            if (!move && e.key !== "PageUp" && e.key !== "PageDown") return;
            e.preventDefault();
            focusDay.current = true;
            setCursor((c) => (move ? addDays(c, move) : addMonths(c, e.key === "PageUp" ? -1 : 1)));
          }}
        >
          {WEEKDAYS.map((d, i) => (
            <span key={d} className={cn("pb-1 text-[11px] font-semibold", i % 6 === 0 ? "text-rose-500" : "text-neutral-400")}>
              {d}
            </span>
          ))}
          {cells.map((date, i) => {
            const selected = date === value;
            const outside = Number(date.slice(5, 7)) !== month;
            return (
              <button
                key={date}
                type="button"
                data-date={date}
                data-cursor={date === cursor ? "" : undefined}
                tabIndex={date === cursor ? 0 : -1}
                aria-label={toText(date)}
                aria-pressed={selected}
                onClick={() => onPick(date)}
                className={cn(
                  "grid size-8 place-items-center rounded-full text-[13px] tabular-nums outline-none hover:bg-sky-100 focus-visible:ring-2 focus-visible:ring-sky-400",
                  i % 7 === 0 || i % 7 === 6 ? "text-rose-600" : "text-neutral-800",
                  outside && "text-neutral-300",
                  date === today && "font-bold ring-1 ring-[#0b5394] ring-inset",
                  selected && "bg-[#0b5394] font-bold text-white hover:bg-[#0b5394]",
                )}
              >
                {Number(date.slice(8))}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2 flex gap-1.5 border-t pt-2">
        {(
          [
            ["Today", today],
            ["Tomorrow", addDays(today, 1)],
          ] as const
        ).map(([label, date]) => (
          <button
            key={label}
            type="button"
            className="flex-1 rounded-full bg-sky-50 py-1.5 text-xs font-semibold text-[#0b5394] hover:bg-sky-100"
            onClick={() => onPick(date)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
