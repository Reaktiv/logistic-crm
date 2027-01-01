"use client";

import { useRef, useState } from "react";
import { Clock } from "lucide-react";
import { ClockPicker } from "@/components/clock-picker";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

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
  const [clockOpen, setClockOpen] = useState(false);
  const timeBox = useRef<HTMLDivElement>(null);

  // A half-typed time already counts as its completed form ("9" = 09:00), so Enter works without leaving the field.
  const emit = (d: string, t: string) => {
    const full = completeTime(t);
    onChange(d && TIME_RE.test(full) ? `${d}T${full}` : "");
  };
  const badTime = time !== "" && time.length === 5 && !TIME_RE.test(time);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-1.5">
      <DateInput
        id={id}
        autoFocus={autoFocus}
        value={date}
        invalid={invalid}
        onChange={(d) => {
          setDate(d);
          emit(d, time);
        }}
      />
      <div ref={timeBox} className="relative">
        <Input
          id={id ? `${id}_time` : undefined}
          aria-label="Time, 24-hour"
          title="24-hour time, e.g. 14:30"
          placeholder="HH:MM"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          className="pr-7 tabular-nums max-md:pl-2"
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
        <Popover open={clockOpen} onOpenChange={setClockOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label="Open clock"
                className="absolute inset-y-0 right-0 grid w-7 place-items-center rounded-r-lg text-neutral-500 outline-none hover:text-[#0b5394] focus-visible:text-[#0b5394]"
              />
            }
          >
            <Clock className="size-4" />
          </PopoverTrigger>
          <PopoverContent anchor={timeBox} align="center" className="w-auto rounded-xl p-3 font-sans">
            {clockOpen && (
              <ClockPicker
                value={TIME_RE.test(completeTime(time)) ? completeTime(time) : ""}
                onChange={(t) => {
                  setTime(t);
                  emit(date, t);
                }}
                onDone={() => setClockOpen(false)}
              />
            )}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
