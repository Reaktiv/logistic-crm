"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Digits typed so far -> "HH:MM" as far as it goes ("9" -> "09", "093" -> "09:3", "1430" -> "14:30"). */
function maskTime(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length === 1 && Number(d) > 2) d = `0${d}`; // 3..9 can only be a one-digit hour
  d = d.slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

/** On leaving the field: "9" / "09" -> "09:00", "14:3" -> "14:30". */
function completeTime(masked: string): string {
  const d = masked.replace(/\D/g, "");
  if (!d) return "";
  const padded = d.length <= 2 ? `${d.padStart(2, "0")}00` : d.padEnd(4, "0");
  return `${padded.slice(0, 2)}:${padded.slice(2, 4)}`;
}

/**
 * Date + time with a 24-hour clock (like Relay), whatever the computer's language is.
 * The browser's own date-time field follows the system locale and shows AM/PM on US systems,
 * so the time is a separate HH:MM field here.
 * Value format is the same as <input type="datetime-local">: "YYYY-MM-DDTHH:MM" ("" until complete).
 */
export function DateTimeInput({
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
  const [date, setDate] = useState(() => value.slice(0, 10));
  const [time, setTime] = useState(() => value.slice(11, 16));

  // A half-typed time already counts as its completed form ("9" = 09:00), so Enter works without leaving the field.
  const emit = (d: string, t: string) => {
    const full = completeTime(t);
    onChange(d && TIME_RE.test(full) ? `${d}T${full}` : "");
  };
  const badTime = time !== "" && time.length === 5 && !TIME_RE.test(time);

  return (
    <div className="grid grid-cols-[1fr_4.5rem] gap-1.5 max-md:grid-cols-[1fr_5.25rem]">
      <Input
        id={id}
        type="date"
        autoFocus={autoFocus}
        value={date}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          setDate(e.target.value);
          emit(e.target.value, time);
        }}
      />
      <Input
        id={id ? `${id}_time` : undefined}
        aria-label="Time, 24-hour"
        title="24-hour time, e.g. 14:30"
        placeholder="HH:MM"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        className="text-center tabular-nums max-md:px-1"
        value={time}
        aria-invalid={invalid || badTime || undefined}
        onChange={(e) => {
          const t = maskTime(e.target.value);
          setTime(t);
          emit(date, t);
        }}
        onBlur={() => {
          const t = completeTime(time);
          if (t !== time) setTime(t);
        }}
      />
    </div>
  );
}
