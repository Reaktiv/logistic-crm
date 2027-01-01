"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ChevronsUpDown, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DateTimeInput } from "@/components/date-time-input";
import { TimezoneSelect } from "@/components/timezone-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/native-select";
import { applyDbChange } from "@/lib/data";
import { formatShortInTz, money, normalizeLoadId, toLocalInput, zonedToMs } from "@/lib/format";
import { findClashes, isOpen } from "@/lib/overlap";
import { sendDone, sendTyping } from "@/lib/realtime";
import { byOrder, closeLoadSheet, latestDispatchers, useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase/client";
import { LOAD_STATUSES, LOAD_STATUS_STYLE, type Load, type LoadStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Centred dialog used for both "+ Add load" and editing a load from the Loads page. */
export function LoadSheet() {
  const { open, loadId, session } = useApp((s) => s.loadSheet);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeLoadSheet()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-y-auto p-0 sm:max-h-[calc(100vh-4rem)] sm:max-w-5xl">
        <DialogHeader className="flex-row items-center gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#0b5394] text-white">
            <Truck className="size-5" />
          </span>
          <div className="space-y-0.5">
            <DialogTitle>{loadId ? "Edit load" : "Add load"}</DialogTitle>
            <DialogDescription>
              {loadId ? "Changes appear on every open screen." : "Book a load exactly as it shows on Relay."}
            </DialogDescription>
          </div>
        </DialogHeader>
        {open && <LoadForm key={`${loadId ?? "new"}-${session}`} loadId={loadId} />}
      </DialogContent>
    </Dialog>
  );
}

type FormState = {
  load_id: string;
  driver_id: string;
  dispatcher_id: string;
  pickup_local: string;
  pickup_tz: string;
  pickup_location: string;
  dropoff_local: string;
  dropoff_tz: string;
  dropoff_location: string;
  miles: string;
  rate: string;
  status: LoadStatus;
};

const SHARED_FIELDS = ["load_id", "pickup_location", "dropoff_location", "miles", "rate"] as const;

function initialState(load: Load | undefined): FormState {
  if (!load) {
    return {
      load_id: "",
      driver_id: "",
      dispatcher_id: "",
      pickup_local: "",
      pickup_tz: "America/New_York",
      pickup_location: "",
      dropoff_local: "",
      dropoff_tz: "America/New_York",
      dropoff_location: "",
      miles: "",
      rate: "",
      status: "booked",
    };
  }
  return {
    load_id: load.load_id,
    driver_id: load.driver_id,
    dispatcher_id: load.dispatcher_id,
    pickup_local: toLocalInput(load.pickup_at, load.pickup_tz),
    pickup_tz: load.pickup_tz,
    pickup_location: load.pickup_location,
    dropoff_local: toLocalInput(load.dropoff_at, load.dropoff_tz),
    dropoff_tz: load.dropoff_tz,
    dropoff_location: load.dropoff_location,
    miles: String(load.miles),
    rate: String(load.rate),
    status: load.status,
  };
}

/** Trips longer than this get a "check the dates" warning in the form. */
const LONG_TRIP_DAYS = 14;

const isNumber = (v: string) => /^\d+(\.\d+)?$/.test(v.trim());

function LoadForm({ loadId }: { loadId: string | null }) {
  const load = useApp((s) => (loadId ? s.loads[loadId] : undefined));
  const drivers = useApp((s) => s.drivers);
  const companies = useApp((s) => s.companies);
  const dispatchers = useApp((s) => s.dispatchers);

  const [f, setF] = useState<FormState>(() => initialState(load));
  // Form-only: narrows the driver list. The saved company always comes from the driver (in the database).
  const [companyId, setCompanyId] = useState<string>(() => load?.company_id ?? "");
  // result of the last duplicate check, remembered together with the ID it was made for
  const [dupCheck, setDupCheck] = useState<{ id: string; exists: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Live typing on a shared (existing) row: other screens see in-progress values.
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setF((prev) => ({ ...prev, [key]: value }));
    if (loadId && (SHARED_FIELDS as readonly string[]).includes(key)) {
      sendTyping("loads", loadId, key, String(value));
    }
  };
  useEffect(() => {
    if (!loadId) return;
    return () => SHARED_FIELDS.forEach((field) => sendDone("loads", loadId, field));
  }, [loadId]);

  // Live duplicate check, in two steps: loads already on this screen answer on the same keystroke (and
  // when somebody else adds the ID while this form is open); the database then covers all older loads.
  const idNorm = normalizeLoadId(f.load_id);
  const onScreen = useApp(
    (s) => idNorm !== "" && Object.values(s.loads).some((l) => l.id !== loadId && normalizeLoadId(l.load_id) === idNorm),
  );
  useEffect(() => {
    const id = f.load_id.trim();
    if (!id) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const { data, error } = await getSupabase().rpc("load_id_exists", {
        p_load_id: id,
        ...(loadId ? { p_exclude_id: loadId } : {}),
      });
      if (!cancelled && !error) setDupCheck({ id, exists: Boolean(data) });
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [f.load_id, loadId]);

  const duplicate = onScreen || (dupCheck !== null && dupCheck.id === f.load_id.trim() && dupCheck.exists);

  const driver = drivers[f.driver_id];
  const dispatcher = dispatchers[f.dispatcher_id];
  const companyColor = companies[companyId]?.color ?? null;

  const miles = isNumber(f.miles) ? Number(f.miles) : NaN;
  const rate = isNumber(f.rate) ? Number(f.rate) : NaN;
  const rpm = miles > 0 && rate > 0 ? rate / miles : null;
  // Preview only. Existing loads keep their snapshot % unless the dispatcher changes.
  const pct =
    load && load.dispatcher_id === f.dispatcher_id ? load.commission_pct : (dispatcher?.commission_pct ?? null);
  const commission = rate > 0 && pct != null ? (rate * pct) / 100 : null;

  // A driver cannot be on two loads at once (the database refuses it too).
  const allLoads = useApp((s) => s.loads);
  const pickupMs = f.pickup_local ? zonedToMs(f.pickup_local, f.pickup_tz) : NaN;
  const dropoffMs = f.dropoff_local ? zonedToMs(f.dropoff_local, f.dropoff_tz) : NaN;
  const clash = findClashes(isOpen(f) ? Object.values(allLoads) : [], f.driver_id, loadId, pickupMs, dropoffMs);

  // "live" errors show as soon as they are known; the rest after Save
  const live = new Set<keyof FormState>();
  const errors: Partial<Record<keyof FormState, string>> = {};
  if (!f.load_id.trim()) errors.load_id = "Load ID is required";
  else if (duplicate) {
    errors.load_id = "This load already exists";
    live.add("load_id");
  }
  const companyError = !companyId ? "Choose a company" : undefined;
  if (!f.driver_id) errors.driver_id = "Choose a driver";
  if (!f.dispatcher_id) errors.dispatcher_id = "Choose a dispatcher";
  if (!f.pickup_local) errors.pickup_local = "Pickup date & time is required";
  else if (clash.before) {
    errors.pickup_local = `Driver is still on load ${clash.before.load_id} until ${formatShortInTz(clash.before.dropoff_at, clash.before.dropoff_tz)}`;
    live.add("pickup_local");
  }
  if (!f.pickup_location.trim()) errors.pickup_location = "Pickup location is required";
  if (!f.dropoff_local) errors.dropoff_local = "Drop-off date & time is required";
  else if (dropoffMs <= pickupMs) {
    errors.dropoff_local = "Drop-off must be after pickup";
    live.add("dropoff_local");
  } else if (clash.after) {
    errors.dropoff_local = `Must end before the driver's next load ${clash.after.load_id}, pickup ${formatShortInTz(clash.after.pickup_at, clash.after.pickup_tz)}`;
    live.add("dropoff_local");
  }
  if (!f.dropoff_location.trim()) errors.dropoff_location = "Drop-off location is required";
  // Not an error, just a nudge: a trip this long is almost always a wrong date (usually the year).
  const tripDays =
    f.pickup_local && f.dropoff_local
      ? (dropoffMs - pickupMs) / 86_400_000
      : 0;
  const longTrip = tripDays > LONG_TRIP_DAYS ? `Drop-off is ${Math.round(tripDays)} days after pickup — check the dates and the year.` : null;
  if (!isNumber(f.miles) || miles <= 0) errors.miles = "Numbers only, greater than 0";
  if (!isNumber(f.rate) || rate <= 0) errors.rate = "Numbers only, e.g. 2528.75";
  const valid = Object.keys(errors).length === 0;
  const show = (key: keyof FormState) =>
    submitted || live.has(key)
      ? errors[key]
      : (key === "miles" || key === "rate") && f[key] && errors[key]
        ? errors[key]
        : undefined;

  async function onDelete() {
    if (!loadId || !load) return;
    setDeleting(true);
    const { error } = await getSupabase().from("loads").delete().eq("id", loadId);
    setDeleting(false);
    if (error) {
      toast.error(`Not deleted: ${error.message}`);
      return;
    }
    // remove it here right away; every other screen gets the delete from the database broadcast
    applyDbChange({ table: "loads", operation: "DELETE", record: null, old_record: load as unknown as Record<string, unknown> });
    toast.success(`Load ${load.load_id} deleted`);
    setConfirmDelete(false);
    closeLoadSheet();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!valid) return;
    setSaving(true);
    const args = {
      p_load_id: f.load_id.trim(),
      p_driver_id: f.driver_id,
      p_pickup_local: f.pickup_local,
      p_pickup_tz: f.pickup_tz,
      p_pickup_location: f.pickup_location,
      p_dropoff_local: f.dropoff_local,
      p_dropoff_tz: f.dropoff_tz,
      p_dropoff_location: f.dropoff_location,
      p_miles: miles,
      p_rate: rate,
      p_dispatcher_id: f.dispatcher_id,
    };
    const sb = getSupabase();
    const { data, error } = loadId
      ? await sb.rpc("update_load", { ...args, p_id: loadId, p_status: f.status })
      : await sb.rpc("add_load", args);
    setSaving(false);
    if (error) {
      if (error.message.includes("already exists")) setDupCheck({ id: args.p_load_id, exists: true });
      setError(error.message);
      toast.error(error.message);
      return;
    }
    // Show it on this screen right away; every other screen gets it from the database broadcast.
    applyDbChange({
      table: "loads",
      operation: loadId ? "UPDATE" : "INSERT",
      record: data as unknown as Record<string, unknown>,
      old_record: (load as unknown as Record<string, unknown>) ?? null,
    });
    toast.success(loadId ? `Load ${args.p_load_id} updated` : `Load ${args.p_load_id} added`);
    closeLoadSheet();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-1 flex-col border-t" noValidate>
      <div className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Load ID" htmlFor="load_id" error={show("load_id")}>
          <Input
            id="load_id"
            autoFocus={!loadId}
            autoComplete="off"
            placeholder="115TB8G9H"
            value={f.load_id}
            aria-invalid={Boolean(show("load_id"))}
            className={cn(
              duplicate &&
                "border-red-500 bg-red-50 font-medium text-red-700 focus-visible:border-red-500 focus-visible:ring-red-300 aria-invalid:border-red-500 aria-invalid:ring-red-300",
            )}
            onChange={(e) => set("load_id", e.target.value)}
          />
        </Field>

        <Field label="Company" htmlFor="company" error={submitted ? companyError : undefined}>
          <NativeSelect
            id="company"
            value={companyId}
            // tinted with the company's own colour (Settings -> Companies)
            className={cn("color-select", companyColor && "font-medium")}
            style={
              companyColor
                ? {
                    backgroundColor: `color-mix(in srgb, ${companyColor} 14%, white)`,
                    borderColor: `color-mix(in srgb, ${companyColor} 45%, white)`,
                    color: `color-mix(in srgb, ${companyColor} 70%, black)`,
                  }
                : undefined
            }
            onChange={(e) => {
              const id = e.target.value;
              setCompanyId(id);
              // a driver from another company no longer fits: clear it
              if (driver && driver.company_id !== id) setF((prev) => ({ ...prev, driver_id: "" }));
            }}
          >
            <option value="" className="border-neutral-300 bg-white font-normal text-neutral-500">—</option>
            {Object.values(companies)
              .filter((c) => c.is_active || c.id === companyId)
              .sort(byOrder)
              .map((c) => (
                <option
                  key={c.id}
                  value={c.id}
                  className="border-neutral-300 bg-white text-neutral-900"
                  style={
                    c.color
                      ? {
                          backgroundColor: `color-mix(in srgb, ${c.color} 14%, white)`,
                          borderColor: `color-mix(in srgb, ${c.color} 45%, white)`,
                          color: `color-mix(in srgb, ${c.color} 70%, black)`,
                        }
                      : undefined
                  }
                >
                  {c.name}
                </option>
              ))}
          </NativeSelect>
        </Field>

        <Field label="Driver" error={show("driver_id")}>
          <DriverPicker
            value={f.driver_id}
            companyId={companyId}
            invalid={Boolean(show("driver_id"))}
            onChange={(id) => {
              // dispatcher is pre-filled with the one of the driver's latest load (can be changed)
              const dispatcherId = latestDispatchers(useApp.getState().loads)[id] ?? "";
              setF((prev) => ({ ...prev, driver_id: id, dispatcher_id: dispatcherId }));
            }}
          />
        </Field>

        <Field label="Dispatcher" htmlFor="dispatcher" error={show("dispatcher_id")}>
          <NativeSelect id="dispatcher" value={f.dispatcher_id} onChange={(e) => set("dispatcher_id", e.target.value)}>
            <option value="">—</option>
            {Object.values(dispatchers)
              .filter((d) => d.is_active || d.id === f.dispatcher_id)
              .sort(byOrder)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </NativeSelect>
        </Field>

        <div className="col-span-full grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 sm:grid-cols-2 lg:grid-cols-4 [&_input]:bg-white">
          <div className="col-span-full flex items-center gap-1.5 text-xs font-semibold tracking-wide text-emerald-800 uppercase">
            <ArrowUpFromLine className="size-3.5" /> Pickup
          </div>
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3 max-md:grid-cols-[minmax(0,1fr)_4.75rem] max-md:gap-2 sm:col-span-2">
          <Field label="Date & time" htmlFor="pickup_local" error={show("pickup_local")}>
            <DateTimeInput id="pickup_local" value={f.pickup_local} invalid={Boolean(show("pickup_local"))} onChange={(v) => set("pickup_local", v)} />
          </Field>
          <Field label="Timezone" htmlFor="pickup_tz">
            <TimezoneSelect id="pickup_tz" value={f.pickup_tz} onChange={(e) => set("pickup_tz", e.target.value)} />
          </Field>
        </div>
        <Field className="sm:col-span-2" label="Location" htmlFor="pickup_location" error={show("pickup_location")}>
          <Input id="pickup_location" placeholder="City, ST" value={f.pickup_location} onChange={(e) => set("pickup_location", e.target.value)} />
        </Field>
        </div>

        <div className="col-span-full grid gap-3 rounded-lg border border-orange-200 bg-orange-50/70 p-3 sm:grid-cols-2 lg:grid-cols-4 [&_input]:bg-white">
          <div className="col-span-full flex items-center gap-1.5 text-xs font-semibold tracking-wide text-orange-800 uppercase">
            <ArrowDownToLine className="size-3.5" /> Drop-off
          </div>
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3 max-md:grid-cols-[minmax(0,1fr)_4.75rem] max-md:gap-2 sm:col-span-2">
          <Field label="Date & time" htmlFor="dropoff_local" error={show("dropoff_local")}>
            <DateTimeInput id="dropoff_local" value={f.dropoff_local} invalid={Boolean(show("dropoff_local"))} onChange={(v) => set("dropoff_local", v)} />
            {longTrip && !show("dropoff_local") && (
              <p className="text-xs font-medium text-amber-700" data-testid="long-trip-warning">
                {longTrip}
              </p>
            )}
          </Field>
          <Field label="Timezone" htmlFor="dropoff_tz">
            <TimezoneSelect id="dropoff_tz" value={f.dropoff_tz} onChange={(e) => set("dropoff_tz", e.target.value)} />
          </Field>
        </div>
        <Field className="sm:col-span-2" label="Location" htmlFor="dropoff_location" error={show("dropoff_location")}>
          <Input id="dropoff_location" placeholder="City, ST" value={f.dropoff_location} onChange={(e) => set("dropoff_location", e.target.value)} />
        </Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <Field label="Miles" htmlFor="miles" error={show("miles")}>
            <Input id="miles" inputMode="decimal" autoComplete="off" placeholder="1194" value={f.miles} aria-invalid={Boolean(show("miles"))} onChange={(e) => set("miles", e.target.value)} />
          </Field>
          <Field label="Rate $" htmlFor="rate" error={show("rate")}>
            <Input id="rate" inputMode="decimal" autoComplete="off" placeholder="9000.00" value={f.rate} aria-invalid={Boolean(show("rate"))} onChange={(e) => set("rate", e.target.value)} />
          </Field>
        </div>

        {loadId && (
          <Field label="Status" htmlFor="status">
            <NativeSelect
              id="status"
              value={f.status}
              className={cn("color-select font-medium", LOAD_STATUS_STYLE[f.status])}
              onChange={(e) => set("status", e.target.value as LoadStatus)}
            >
              {LOAD_STATUSES.map((s) => (
                <option key={s.value} value={s.value} className={LOAD_STATUS_STYLE[s.value]}>
                  {s.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}

        <dl className={cn("grid grid-cols-2 gap-3 self-end rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-sm", loadId ? "lg:col-span-1 sm:col-span-2" : "sm:col-span-2")}>
          <div>
            <dt className="text-xs text-indigo-700">$/mile</dt>
            <dd className="font-semibold text-indigo-950 tabular-nums" data-testid="preview-rpm">{rpm != null ? money(rpm) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-indigo-700">Commission{pct != null ? ` (${pct}%)` : ""}</dt>
            <dd className="font-semibold text-indigo-950 tabular-nums" data-testid="preview-commission">{commission != null ? money(commission) : "—"}</dd>
          </div>
        </dl>

        {error && (
          <p role="alert" className="col-span-full text-sm text-red-600">
            {error}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 rounded-b-xl border-t bg-white">
        <div className="mx-auto flex w-full max-w-5xl justify-end gap-2 p-4">
          {loadId && (
            <Button
              type="button"
              variant="outline"
              className="mr-auto border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
              disabled={saving}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
          <Button type="button" variant="outline" onClick={closeLoadSheet}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || duplicate}>
            {saving ? "Saving…" : loadId ? "Save changes" : "Save load"}
          </Button>
        </div>
      </div>

      {/* deleting asks once more: it cannot be undone from the app */}
      <Dialog open={confirmDelete} onOpenChange={(o) => !deleting && setConfirmDelete(o)}>
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete load {load?.load_id}?</DialogTitle>
            <DialogDescription>
              The load disappears from every screen and from all totals. This cannot be undone. If the load was only
              cancelled, rejected or removed, change its status instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={deleting} onClick={() => setConfirmDelete(false)}>
              Keep load
            </Button>
            <Button type="button" variant="destructive" disabled={deleting} data-testid="confirm-delete-load" onClick={() => void onDelete()}>
              {deleting ? "Deleting…" : "Delete load"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  className,
  children,
}: {
  label: string;
  className?: string;
  htmlFor?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <Label htmlFor={htmlFor} className="text-xs text-neutral-600">
        {label}
      </Label>
      {children}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Searchable driver select, limited to the chosen company. */
function DriverPicker({
  value,
  companyId,
  invalid,
  onChange,
}: {
  value: string;
  companyId: string;
  invalid?: boolean;
  onChange: (id: string) => void;
}) {
  const drivers = useApp((s) => s.drivers);
  const [open, setOpen] = useState(false);

  const list = useMemo(
    () =>
      Object.values(drivers)
        .filter((d) => d.company_id === companyId && (d.is_active || d.id === value))
        .sort(byOrder),
    [drivers, companyId, value],
  );

  const selected = drivers[value];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={!companyId}
        render={
          <button
            type="button"
            aria-label="Driver"
            data-invalid={invalid || undefined}
            className={cn(
              "flex h-8 w-full items-center justify-between rounded-lg border border-input bg-white px-2.5 text-left text-sm outline-none",
              "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-invalid:border-destructive",
              "disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:opacity-60",
            )}
          />
        }
      >
        <span className={cn("truncate", !selected && "text-muted-foreground")}>
          {selected ? selected.name : companyId ? "Search driver…" : "Choose a company first"}
        </span>
        <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-72 p-0">
        <Command>
          <CommandInput placeholder="Search driver…" />
          <CommandList>
            <CommandEmpty>No driver found.</CommandEmpty>
            <CommandGroup>
              {list.map((d) => (
                <CommandItem
                  key={d.id}
                  value={d.name}
                  data-checked={d.id === value}
                  onSelect={() => {
                    onChange(d.id);
                    setOpen(false);
                  }}
                >
                  <span className="truncate">{d.name}</span>
                  {d.is_team && <span className="rounded bg-neutral-200 px-1 text-[10px] font-medium">TEAM</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
