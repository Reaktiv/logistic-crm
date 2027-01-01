"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { companyTint } from "@/components/company-tag";
import { DateInput } from "@/components/date-input";
import { NativeSelect } from "@/components/native-select";
import { applyDbChange } from "@/lib/data";
import { getSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Row = { id: string } & Record<string, unknown>;

export type FieldDef = {
  key: string;
  label: string;
  type: "text" | "number" | "integer" | "checkbox" | "select" | "color" | "date";
  required?: boolean;
  /** empty input is stored as NULL */
  nullable?: boolean;
  /** a select shows each option in its colour, when it has one */
  options?: { value: string; label: string; color?: string | null }[];
  defaultValue?: string | boolean;
  /** how the value is shown in the table (defaults to the raw value) */
  render?: (row: Row) => React.ReactNode;
  align?: "right";
  /** edited in the form but has no table column of its own */
  hideInTable?: boolean;
  /** shown as a table column only: not in the form and never sent to the database */
  formHidden?: boolean;
};

type TableName = "companies" | "dispatchers" | "drivers" | "driver_statuses";

/** Simple CRUD table + dialog used by all three Settings pages. */
export function CrudTable({
  table,
  title,
  singular,
  fields,
  rows,
  toolbar,
  reorder = false,
}: {
  table: TableName;
  title: string;
  singular: string;
  fields: FieldDef[];
  rows: Row[];
  toolbar?: React.ReactNode;
  /** rows are ordered by dragging them (then Save order) instead of typing a sort number */
  reorder?: boolean;
}) {
  // Drag-to-reorder: `draft` is the not-yet-saved order (row ids); null = nothing moved.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const savedIds = rows.map((r) => r.id);
  const shown = draft
    ? [
        ...draft.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => Boolean(r)),
        ...rows.filter((r) => !draft.includes(r.id)), // added on another screen meanwhile
      ]
    : rows;
  const dirty = draft !== null && shown.some((r, i) => r.id !== savedIds[i]);

  function moveOver(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = shown.map((r) => r.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setDraft(ids);
  }

  async function saveOrder() {
    setSavingOrder(true);
    const sb = getSupabase();
    const changed = shown.map((r, i) => ({ row: r, sort_order: i + 1 })).filter((c) => c.row.sort_order !== c.sort_order);
    const results = await Promise.all(
      changed.map((c) => sb.from(table).update({ sort_order: c.sort_order } as never).eq("id", c.row.id).select().single()),
    );
    setSavingOrder(false);
    const failed = results.find((r) => r.error);
    for (const r of results) {
      if (r.data) applyDbChange({ table, operation: "UPDATE", record: r.data as Row, old_record: null });
    }
    if (failed?.error) {
      toast.error(`Order not saved: ${failed.error.message}`);
      return;
    }
    setDraft(null);
    toast.success("Order saved");
  }

  const columns = fields.filter((f) => !f.hideInTable);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  async function remove(row: Row) {
    const { error } = await getSupabase().from(table).delete().eq("id", row.id);
    if (error) {
      toast.error(
        error.code === "23503"
          ? table === "driver_statuses"
            ? `${String(row.name)} is the status of some drivers. Move them to another status first.`
            : `${String(row.name)} is used by existing drivers or loads. Set it to inactive instead.`
          : error.message,
      );
    } else {
      applyDbChange({ table, operation: "DELETE", record: null, old_record: row });
      toast.success(`${String(row.name)} deleted`);
    }
    setDeleting(null);
  }

  return (
    <div className="p-3">
      <div className="mb-2 flex items-center gap-2">
        <h1 className="text-base font-semibold">{title}</h1>
        {toolbar}
        {reorder && !dirty && <span className="ml-2 text-xs text-neutral-500">Drag a row up or down to change the order.</span>}
        {dirty && (
          <>
            <span className="ml-2 text-xs font-medium text-amber-700">Order changed — not saved yet</span>
            <Button size="sm" disabled={savingOrder} onClick={() => void saveOrder()}>
              {savingOrder ? "Saving…" : "Save order"}
            </Button>
            <Button size="sm" variant="outline" disabled={savingOrder} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </>
        )}
        <Button size="sm" className="ml-auto" onClick={() => setEditing("new")}>
          Add {singular}
        </Button>
      </div>
      <table className="grid-table" data-testid={`settings-${table}`}>
        <thead>
          <tr>
            <th className="w-0">#</th>
            {columns.map((f) => (
              <th key={f.key} className={f.align === "right" ? "num" : undefined}>
                {f.label}
              </th>
            ))}
            <th className="w-0" />
          </tr>
        </thead>
        <tbody>
          {shown.map((row, index) => (
            <tr
              key={row.id}
              data-row={String(row.name)}
              className={cn(
                row.is_active === false && "muted",
                // pressed: the row lifts (white, outlined); while dragging: its slot in the list is highlighted
                reorder && "cursor-grab active:cursor-grabbing active:[&>td]:bg-white active:outline-2 active:-outline-offset-1 active:outline-neutral-400",
                dragId === row.id && "outline-2 -outline-offset-1 outline-blue-500 [&>td]:bg-blue-50!",
              )}
              draggable={reorder || undefined}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", row.id);
                e.dataTransfer.setDragImage(dragCard(String(row.name), e.currentTarget.offsetWidth), 20, 18);
                setDragId(row.id);
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                moveOver(row.id);
              }}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={() => setDragId(null)}
            >
              <td className="whitespace-nowrap text-neutral-500 tabular-nums" title={reorder ? "Drag to reorder" : undefined}>
                <span className="flex items-center gap-1.5">
                  {index + 1}
                </span>
              </td>
              {columns.map((f) => (
                <td key={f.key} className={f.align === "right" ? "num" : undefined}>
                  {f.render
                    ? f.render(row)
                    : f.type === "checkbox"
                      ? row[f.key]
                        ? "Yes"
                        : "No"
                      : f.type === "select"
                        ? (f.options?.find((o) => o.value === row[f.key])?.label ?? "")
                        : String(row[f.key] ?? "")}
                </td>
              ))}
              <td>
                <div className="flex gap-1">
                  <Button size="xs" variant="outline" onClick={() => setEditing(row)}>
                    Edit
                  </Button>
                  <Button size="xs" variant="ghost" className="text-red-600" onClick={() => setDeleting(row)}>
                    Delete
                  </Button>
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length + 2} className="py-6! text-center! text-neutral-500">
                Nothing here yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:max-w-md">
          <div>
          {editing !== null && (
            <RowForm
              key={editing === "new" ? "new" : editing.id}
              table={table}
              singular={singular}
              fields={fields.filter((f) => !f.formHidden)}
              row={editing === "new" ? null : editing}
              nextSortOrder={reorder ? Math.max(0, ...rows.map((r) => Number(r.sort_order) || 0)) + 1 : undefined}
              onDone={() => setEditing(null)}
            />
          )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete {String(deleting?.name ?? "")}?</DialogTitle>
            <DialogDescription>
              This cannot be undone. Anything with history (drivers, loads) cannot be deleted — set it to inactive instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => deleting && void remove(deleting)}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * What follows the cursor while a row is dragged: a solid white "button" with the row's name.
 * (The browser's default is a see-through copy of the row, which is hard to read over the table.)
 */
function dragCard(name: string, rowWidth: number): HTMLElement {
  const card = document.createElement("div");
  card.textContent = `⋮⋮  ${name}`;
  Object.assign(card.style, {
    position: "fixed",
    top: "-1000px",
    left: "0",
    boxSizing: "border-box",
    width: `${Math.min(Math.max(rowWidth * 0.4, 220), 420)}px`,
    padding: "8px 12px",
    background: "#ffffff",
    color: "#0a0a0a",
    border: "1.5px solid #171717",
    borderRadius: "8px",
    font: "600 13px/1.2 var(--font-sans), system-ui, sans-serif",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(card);
  // the browser takes its snapshot right after dragstart; the element is not needed afterwards
  setTimeout(() => card.remove(), 0);
  return card;
}

function RowForm({
  table,
  singular,
  fields,
  row,
  nextSortOrder,
  onDone,
}: {
  table: TableName;
  singular: string;
  fields: FieldDef[];
  row: Row | null;
  nextSortOrder?: number;
  onDone: () => void;
}) {
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(
      fields.map((f) => {
        const v = row ? row[f.key] : f.defaultValue;
        return [f.key, f.type === "checkbox" ? Boolean(v ?? false) : v == null ? "" : String(v)];
      }),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {};
    for (const f of fields) {
      const v = values[f.key];
      if (f.type === "checkbox") {
        payload[f.key] = v;
        continue;
      }
      const text = String(v).trim();
      if (!text) {
        if (f.required) return setError(`${f.label} is required`);
        payload[f.key] = f.nullable || f.type === "text" ? null : 0;
        continue;
      }
      if (f.type === "number" || f.type === "integer") {
        const ok = f.type === "integer" ? /^-?\d+$/.test(text) : /^\d+(\.\d+)?$/.test(text);
        if (!ok) return setError(`${f.label}: numbers only`);
        // telegram ids can exceed JS safe integers: send big integers as text, Postgres casts them
        payload[f.key] = f.type === "integer" && text.length > 15 ? text : Number(text);
      } else {
        payload[f.key] = text;
      }
    }
    // lists ordered by dragging: a new row goes to the end
    if (!row && nextSortOrder !== undefined) payload.sort_order = nextSortOrder;
    setSaving(true);
    setError(null);
    const sb = getSupabase();
    const { data, error } = row
      ? await sb.from(table).update(payload as never).eq("id", row.id).select().single()
      : await sb.from(table).insert(payload as never).select().single();
    setSaving(false);
    if (error) {
      setError(error.code === "23505" ? "That name (or Telegram ID) is already used." : error.message);
      return;
    }
    applyDbChange({ table, operation: row ? "UPDATE" : "INSERT", record: data as Row, old_record: row });
    toast.success(`${String((data as Row).name)} saved`);
    onDone();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <DialogHeader>
        <DialogTitle>{row ? `Edit ${singular}` : `Add ${singular}`}</DialogTitle>
      </DialogHeader>
      {fields.map((f) => {
        const id = `f-${f.key}`;
        if (f.type === "checkbox") {
          return (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <input
                id={id}
                type="checkbox"
                className="size-4"
                checked={Boolean(values[f.key])}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
              />
              {f.label}
            </label>
          );
        }
        if (f.type === "color") {
          return (
            <div key={f.key} className="space-y-1">
              <Label className="text-xs text-neutral-600">{f.label}</Label>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={f.label}>
                {f.options?.map((o) => {
                  const selected = values[f.key] === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={o.label}
                      title={o.label}
                      onClick={() => setValues((v) => ({ ...v, [f.key]: o.value }))}
                      className={cn(
                        "grid size-7 place-items-center rounded-full border border-black/10 text-xs font-bold text-white outline-offset-2",
                        selected && "outline-2 outline-neutral-900",
                        !o.value && "bg-white text-neutral-400",
                      )}
                      style={o.value ? { backgroundColor: o.value } : undefined}
                    >
                      {selected ? "✓" : !o.value ? "–" : ""}
                    </button>
                  );
                })}
                {/* any other colour */}
                <label
                  title="Other colour"
                  className={cn(
                    "relative grid size-7 cursor-pointer place-items-center overflow-hidden rounded-full border border-black/10 text-xs font-bold outline-offset-2",
                    values[f.key] && !f.options?.some((o) => o.value === values[f.key]) && "outline-2 outline-neutral-900",
                  )}
                  style={{
                    background:
                      values[f.key] && !f.options?.some((o) => o.value === values[f.key])
                        ? String(values[f.key])
                        : "conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
                  }}
                >
                  <input
                    type="color"
                    aria-label="Other colour"
                    className="absolute inset-0 cursor-pointer opacity-0"
                    value={/^#[0-9a-f]{6}$/i.test(String(values[f.key])) ? String(values[f.key]) : "#888888"}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value.toLowerCase() }))}
                  />
                </label>
              </div>
            </div>
          );
        }
        return (
          <div key={f.key} className="space-y-1">
            <Label htmlFor={id} className="text-xs text-neutral-600">
              {f.label}
            </Label>
            {f.type === "select" ? (
              <NativeSelect
                id={id}
                className={cn(f.options?.some((o) => o.color) && "color-select")}
                style={companyTint(f.options?.find((o) => o.value === values[f.key])?.color)}
                value={String(values[f.key])}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              >
                <option value="" className="border-neutral-300 bg-white font-normal text-neutral-500">—</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value} className="border-neutral-300 bg-white text-neutral-900" style={companyTint(o.color)}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            ) : f.type === "date" ? (
              <DateInput id={id} value={String(values[f.key])} onChange={(date) => setValues((v) => ({ ...v, [f.key]: date }))} />
            ) : (
              <Input
                id={id}
                autoComplete="off"
                inputMode={f.type === "text" ? undefined : "decimal"}
                value={String(values[f.key])}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
