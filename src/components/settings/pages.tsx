"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/native-select";
import { COMPANY_COLORS, CompanyTag, CompanyTagById, companyTint } from "@/components/company-tag";
import { CrudTable, type FieldDef } from "@/components/settings/crud";
import { dateInTz, formatLongDate, money } from "@/lib/format";
import { STATUS_COLORS, statusPillStyle } from "@/lib/types";
import { byOrder, sortedStatuses, useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase/client";

const active: FieldDef = { key: "is_active", label: "Active", type: "checkbox", defaultValue: true };

export function CompaniesSettings() {
  const companies = useApp((s) => s.companies);
  const rows = useMemo(() => Object.values(companies).sort(byOrder), [companies]);
  return (
    <CrudTable
      table="companies"
      title="Companies"
      singular="company"
      rows={rows}
      reorder
      fields={[
        {
          key: "name",
          label: "Name",
          type: "text",
          required: true,
          render: (row) => <CompanyTag name={String(row.name)} color={row.color as string | null} />,
        },
        {
          key: "color",
          label: "Color",
          type: "color",
          nullable: true,
          // a new company starts with the first colour nobody uses yet
          defaultValue: COMPANY_COLORS.find((c) => !rows.some((r) => r.color === c)) ?? COMPANY_COLORS[0],
          options: [...COMPANY_COLORS.map((c) => ({ value: c, label: c })), { value: "", label: "No color" }],
          hideInTable: true,
        },
        active,
      ]}
    />
  );
}

export function DispatchersSettings() {
  const dispatchers = useApp((s) => s.dispatchers);
  const defaultPct = useApp((s) => s.settings?.default_commission_pct ?? 1.5);
  const rows = useMemo(() => Object.values(dispatchers).sort(byOrder), [dispatchers]);
  return (
    <CrudTable
      table="dispatchers"
      title="Dispatchers"
      singular="dispatcher"
      rows={rows}
      reorder
      fields={[
        { key: "name", label: "Name", type: "text", required: true },
        { key: "commission_pct", label: "Commission %", type: "number", required: true, defaultValue: String(defaultPct), align: "right" },
        { key: "telegram_id", label: "Telegram ID", type: "integer", nullable: true },
        active,
      ]}
    />
  );
}

export function DriversSettings() {
  const drivers = useApp((s) => s.drivers);
  const companies = useApp((s) => s.companies);
  const [companyId, setCompanyId] = useState("");
  const today = useApp((s) => (s.now ? dateInTz(s.now, s.settings?.business_tz ?? "America/New_York") : ""));

  const companyList = useMemo(() => Object.values(companies).sort(byOrder), [companies]);
  const rows = useMemo(
    () =>
      Object.values(drivers)
        .filter((d) => !companyId || d.company_id === companyId)
        // grouped by company (in the companies' own order); inside a company the newest drivers
        // come first (by the date they joined), same day: last added first
        .sort(
          (a, b) =>
            (companies[a.company_id]?.sort_order ?? 0) - (companies[b.company_id]?.sort_order ?? 0) ||
            (companies[a.company_id]?.name ?? "").localeCompare(companies[b.company_id]?.name ?? "") ||
            b.joined_on.localeCompare(a.joined_on) ||
            b.created_at.localeCompare(a.created_at) ||
            a.name.localeCompare(b.name),
        ),
    [drivers, companies, companyId],
  );

  return (
    <CrudTable
      table="drivers"
      title="Drivers"
      singular="driver"
      rows={rows}
      toolbar={
        <NativeSelect
          aria-label="Company filter"
          className="color-select ml-2 w-44"
          style={companyTint(companies[companyId]?.color)}
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
        >
          <option value="" className="border-neutral-300 bg-white font-normal text-neutral-900">All companies</option>
          {companyList.map((c) => (
            <option key={c.id} value={c.id} className="border-neutral-300 bg-white text-neutral-900" style={companyTint(c.color)}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      }
      fields={[
        { key: "name", label: "Name", type: "text", required: true },
        { key: "company_id", label: "Company", type: "select", required: true, defaultValue: companyId, render: (row) => <CompanyTagById id={row.company_id as string} />, options: companyList.map((c) => ({ value: c.id, label: c.name, color: c.color })) },
        { key: "is_team", label: "Team", type: "checkbox", defaultValue: false },
        { key: "phone", label: "Phone", type: "text" },
        {
          key: "weekly_target",
          label: "Weekly target (Required)",
          type: "number",
          required: true,
          defaultValue: "4290",
          align: "right",
          render: (r) => money(Number(r.weekly_target)),
        },
        {
          key: "joined_on",
          label: "Joined",
          type: "date",
          required: true,
          defaultValue: today,
          render: (r) => formatLongDate(String(r.joined_on)),
        },
        active,
      ]}
    />
  );
}

/** Board statuses: names, colours, order and which ones count as "ready". */
export function StatusesSettings() {
  const statuses = useApp((s) => s.statuses);
  const rows = useMemo(() => sortedStatuses(statuses), [statuses]);
  return (
    <CrudTable
      table="driver_statuses"
      title="Statuses"
      singular="status"
      rows={rows}
      reorder
      fields={[
        {
          key: "name",
          label: "Name",
          type: "text",
          required: true,
          render: (row) => (
            <span
              className="inline-block min-w-28 rounded-full px-3 py-0.5 text-center text-xs font-bold"
              style={statusPillStyle(row.color as string)}
            >
              {String(row.name)}
            </span>
          ),
        },
        {
          key: "color",
          label: "Color",
          type: "color",
          required: true,
          defaultValue: STATUS_COLORS.find((c) => !rows.some((r) => r.color === c)) ?? STATUS_COLORS[0],
          options: STATUS_COLORS.map((c) => ({ value: c, label: c })),
          hideInTable: true,
        },
        {
          key: "is_ready",
          label: "Counts as ready (Ready trucks number and Ready queue)",
          type: "checkbox",
          defaultValue: false,
          render: (row) => (row.is_ready ? "Yes" : ""),
        },
        {
          key: "is_system",
          label: "Set automatically",
          type: "checkbox",
          formHidden: true,
          render: (row) =>
            row.is_system ? <span className="text-xs text-neutral-500">Yes — can be renamed, not deleted</span> : "",
        },
      ]}
    />
  );
}

const BUSINESS_ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"];

/** Business timezone + default commission: the inputs of the week rule, in one place. */
export function GeneralSettings() {
  const settings = useApp((s) => s.settings);
  const weekStart = useApp((s) => s.weekStart);
  const [tz, setTz] = useState<string | null>(null);
  const [pct, setPct] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!settings) return null;

  const tzValue = tz ?? settings.business_tz;
  const pctValue = pct ?? String(settings.default_commission_pct);
  const zones = BUSINESS_ZONES.includes(tzValue) ? BUSINESS_ZONES : [...BUSINESS_ZONES, tzValue];

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d+(\.\d+)?$/.test(pctValue.trim()) || Number(pctValue) > 100) {
      toast.error("Default commission %: a number between 0 and 100");
      return;
    }
    setSaving(true);
    const { error } = await getSupabase()
      .from("settings")
      .update({ business_tz: tzValue, default_commission_pct: Number(pctValue) })
      .eq("id", 1);
    setSaving(false);
    if (error) toast.error(error.message);
    else {
      toast.success("Settings saved");
      setTz(null);
      setPct(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-3 p-3">
      <h1 className="text-base font-semibold">General</h1>
      <div className="space-y-1">
        <Label htmlFor="business_tz" className="text-xs text-neutral-600">
          Business timezone
        </Label>
        <NativeSelect id="business_tz" value={tzValue} onChange={(e) => setTz(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </NativeSelect>
        <p className="text-xs text-neutral-500">
          A week runs Sunday 00:00 → Saturday 23:59 in this timezone. A load belongs to the week of its pickup date.
          Changing it re-assigns every load to its week. Current week starts {weekStart}.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="default_pct" className="text-xs text-neutral-600">
          Default commission % (for new dispatchers)
        </Label>
        <Input id="default_pct" className="w-32" inputMode="decimal" value={pctValue} onChange={(e) => setPct(e.target.value)} />
      </div>
      <Button type="submit" disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
