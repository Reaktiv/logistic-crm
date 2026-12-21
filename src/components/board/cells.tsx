"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DateTimeInput } from "@/components/date-time-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect } from "@/components/native-select";
import { setDriverReady, updateDriver } from "@/lib/data";
import { ago, dateInTz, daysBetween, formatDate, formatInTz, money, relativeTime, toLocalInput } from "@/lib/format";
import { sendDone, sendTyping, setFocus } from "@/lib/realtime";
import { cellKey, sortedStatuses, useApp } from "@/lib/store";
import { statusPillStyle, TIMEZONES } from "@/lib/types";
import { cn } from "@/lib/utils";

const SAVE_DEBOUNCE_MS = 400;

type TextField = "pu_location" | "current_location" | "notes";

/** Marks a cell another screen is focused on / typing in. */
function remoteProps(color: string | undefined) {
  return color ? { "data-remote": "", style: { "--remote-color": color } as React.CSSProperties } : {};
}

/**
 * Sheet-style text cell.
 *  - every keystroke is broadcast (throttled 50 ms) so other screens see it live;
 *  - saved 400 ms after typing stops and on blur (optimistic, rolled back on error);
 *  - while this screen is typing here, incoming updates never overwrite the cell.
 */
export const TextCell = memo(function TextCell({
  driverId,
  field,
  className,
}: {
  driverId: string;
  field: TextField;
  className?: string;
}) {
  const key = cellKey("drivers", driverId, field);
  const stored = useApp((s) => s.drivers[driverId]?.[field] ?? "");
  const remote = useApp((s) => s.remote[key]);
  const focusColor = useApp((s) => s.focus[key]);

  // non-null only while this screen has typed something that it still "owns"
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const value = draftRef.current;
    if (value === null) return;
    const current = useApp.getState().drivers[driverId]?.[field] ?? "";
    if (value !== current) void updateDriver(driverId, { [field]: value });
  };

  // leaving the board mid-edit still saves
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => () => saveRef.current(), []);

  const value = draft ?? remote?.value ?? stored;

  return (
    <td data-col={field} className={className} {...remoteProps(draft === null ? (remote?.color ?? focusColor) : focusColor)} title={value || undefined}>
      <input
        className="cell-input"
        aria-label={field}
        data-field={field}
        spellCheck={false}
        autoComplete="off"
        value={value}
        onFocus={() => setFocus(key)}
        onChange={(e) => {
          const v = e.target.value;
          draftRef.current = v;
          setDraft(v);
          sendTyping("drivers", driverId, field, v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(save, SAVE_DEBOUNCE_MS);
        }}
        onBlur={() => {
          save();
          draftRef.current = null;
          setDraft(null);
          sendDone("drivers", driverId, field);
          setFocus(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
      />
    </td>
  );
});

export const StatusCell = memo(function StatusCell({ driverId }: { driverId: string }) {
  const key = cellKey("drivers", driverId, "status");
  const status = useApp((s) => s.drivers[driverId]?.status ?? "not_ready");
  const focusColor = useApp((s) => s.focus[key]);
  // statuses come from Settings -> Statuses (names, colours, order)
  const statusMap = useApp((s) => s.statuses);
  const list = useMemo(() => sortedStatuses(statusMap), [statusMap]);
  const current = list.find((s) => s.key === status);
  return (
    <td data-col="status" {...remoteProps(focusColor)}>
      <span className="pill-wrap" style={statusPillStyle(current?.color)}>
        <select
          aria-label="status"
          value={status}
          onFocus={() => setFocus(key)}
          onBlur={() => setFocus(null)}
          onChange={(e) => void updateDriver(driverId, { status: e.target.value })}
        >
          {!current && <option value={status}>{status}</option>}
          {list.map((s) => (
            <option key={s.key} value={s.key} style={statusPillStyle(s.color)}>
              {s.name}
            </option>
          ))}
        </select>
      </span>
    </td>
  );
});

export const PrebookCell = memo(function PrebookCell({ driverId }: { driverId: string }) {
  const key = cellKey("drivers", driverId, "prebook");
  const prebook = useApp((s) => s.drivers[driverId]?.prebook ?? false);
  const focusColor = useApp((s) => s.focus[key]);
  return (
    <td data-col="prebook" {...remoteProps(focusColor)}>
      <span className={`pill-wrap ${prebook ? "pill-yes" : "pill-no"}`}>
        <select
          aria-label="prebook"
          value={prebook ? "yes" : "no"}
          onFocus={() => setFocus(key)}
          onBlur={() => setFocus(null)}
          onChange={(e) => void updateDriver(driverId, { prebook: e.target.value === "yes" })}
        >
          <option value="yes" className="pill-yes">Yes</option>
          <option value="no" className="pill-no">No</option>
        </select>
      </span>
    </td>
  );
});

/** Ready time in its own timezone ("Dec 20, 05:06 CST") + relative; null = "let us know". */
export const ReadyCell = memo(function ReadyCell({ driverId }: { driverId: string }) {
  const key = cellKey("drivers", driverId, "ready_at");
  const readyAt = useApp((s) => s.drivers[driverId]?.ready_at ?? null);
  const readyTz = useApp((s) => s.drivers[driverId]?.ready_tz ?? null);
  const now = useApp((s) => s.now);
  const focusColor = useApp((s) => s.focus[key]);
  const [open, setOpen] = useState(false);

  return (
    <td data-col="ready" {...remoteProps(focusColor)}>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          setFocus(o ? key : null);
        }}
      >
        <PopoverTrigger render={<button type="button" className="cell-button" aria-label="ready time" />}>
          {readyAt ? (
            <>
              {formatInTz(readyAt, readyTz)}
              <span className="rel">{relativeTime(readyAt, now)}</span>
            </>
          ) : (
            "let us know"
          )}
        </PopoverTrigger>
        <PopoverContent align="center" className="w-64 font-sans">
          {open && (
            <ReadyEditor
              driverId={driverId}
              readyAt={readyAt}
              readyTz={readyTz}
              onDone={() => {
                setOpen(false);
                setFocus(null);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </td>
  );
});

function ReadyEditor({
  driverId,
  readyAt,
  readyTz,
  onDone,
}: {
  driverId: string;
  readyAt: string | null;
  readyTz: string | null;
  onDone: () => void;
}) {
  const [tz, setTz] = useState(readyTz ?? "America/New_York");
  const [local, setLocal] = useState(() => toLocalInput(readyAt, readyTz));
  const zones = TIMEZONES.some((t) => t.value === tz) ? TIMEZONES : [...TIMEZONES, { label: tz, value: tz }];
  const save = async (value: string | null) => {
    if (await setDriverReady(driverId, value, tz)) onDone();
  };
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save(local || null);
      }}
    >
      <Label className="text-xs">Ready time</Label>
      <DateTimeInput autoFocus value={local} onChange={setLocal} />
      <NativeSelect aria-label="ready timezone" value={tz} onChange={(e) => setTz(e.target.value)}>
        {zones.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </NativeSelect>
      <div className="flex justify-between gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={() => void save(null)}>
          Unknown
        </Button>
        <Button type="submit" size="sm" disabled={!local}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** Home-time request: date + location. Highlighted when within 3 days. */
export const HomeCell = memo(function HomeCell({ driverId }: { driverId: string }) {
  const key = cellKey("drivers", driverId, "home_by");
  const homeBy = useApp((s) => s.drivers[driverId]?.home_by ?? null);
  const homeLocation = useApp((s) => s.drivers[driverId]?.home_location ?? "");
  const today = useApp((s) => dateInTz(s.now, s.settings?.business_tz ?? "America/New_York"));
  const focusColor = useApp((s) => s.focus[key]);
  const [open, setOpen] = useState(false);

  const days = homeBy ? daysBetween(today, homeBy) : null;
  const text = [formatDate(homeBy), homeLocation].filter(Boolean).join(" · ");

  return (
    <td
      data-col="home"
      className={cn(days !== null && days < 0 && "home-late", days !== null && days >= 0 && days <= 3 && "home-soon")}
      title={days !== null ? (days < 0 ? `${-days}d overdue` : days === 0 ? "today" : `in ${days}d`) : undefined}
      {...remoteProps(focusColor)}
    >
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          setFocus(o ? key : null);
        }}
      >
        <PopoverTrigger render={<button type="button" className="cell-button" aria-label="home by" />}>{text}</PopoverTrigger>
        <PopoverContent align="center" className="w-64 font-sans">
          {open && (
            <HomeEditor
              driverId={driverId}
              homeBy={homeBy}
              homeLocation={homeLocation}
              onDone={() => {
                setOpen(false);
                setFocus(null);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </td>
  );
});

function HomeEditor({
  driverId,
  homeBy,
  homeLocation,
  onDone,
}: {
  driverId: string;
  homeBy: string | null;
  homeLocation: string;
  onDone: () => void;
}) {
  const [date, setDate] = useState(homeBy ?? "");
  const [location, setLocation] = useState(homeLocation);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void updateDriver(driverId, { home_by: date || null, home_location: location.trim() || null });
        onDone();
      }}
    >
      <Label className="text-xs">Needs to be home by</Label>
      <Input type="date" autoFocus value={date} onChange={(e) => setDate(e.target.value)} />
      <Input placeholder="Home location (City, ST)" value={location} onChange={(e) => setLocation(e.target.value)} />
      <div className="flex justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void updateDriver(driverId, { home_by: null, home_location: null });
            onDone();
          }}
        >
          Clear
        </Button>
        <Button type="submit" size="sm">
          Save
        </Button>
      </div>
    </form>
  );
}

/** "Current" — this week's gross: red below Required, green at / above. */
export const CurrentCell = memo(function CurrentCell({ driverId }: { driverId: string }) {
  const gross = useApp((s) => s.drivers[driverId]?.current_week_gross ?? 0);
  const target = useApp((s) => s.drivers[driverId]?.weekly_target ?? 0);
  return (
    <td className={gross >= target ? "money-ok" : "money-low"} data-field="current" data-col="gross">
      {money(gross)}
    </td>
  );
});

export const UpdatedCell = memo(function UpdatedCell({ driverId }: { driverId: string }) {
  const at = useApp((s) => s.drivers[driverId]?.status_updated_at ?? null);
  const now = useApp((s) => s.now);
  return <td className="updated" data-col="updated">{ago(at, now)}</td>;
});
