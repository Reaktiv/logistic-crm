"use client";

import { useApp } from "@/lib/store";

/** The colours offered for a company (Settings -> Companies). */
export const COMPANY_COLORS = [
  "#2563eb", "#16a34a", "#dc2626", "#d97706", "#7c3aed",
  "#0891b2", "#db2777", "#65a30d", "#ea580c", "#475569",
];

/** Inline colours for a select / option tinted with a company colour (undefined = plain). */
export function companyTint(color: string | null | undefined): React.CSSProperties | undefined {
  if (!color) return undefined;
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, white)`,
    borderColor: `color-mix(in srgb, ${color} 45%, white)`,
    color: `color-mix(in srgb, ${color} 70%, black)`,
  };
}

/** Company name as a small tag in the company's colour (plain text when it has none). */
export function CompanyTag({ name, color }: { name: string; color?: string | null }) {
  if (!name) return null;
  if (!color) return <>{name}</>;
  return (
    <span
      data-company-color={color}
      className="inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pr-2 pl-1.5 align-middle font-medium"
      style={{ backgroundColor: `color-mix(in srgb, ${color} 14%, white)`, color: `color-mix(in srgb, ${color} 70%, black)` }}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Same tag, looked up by company id. */
export function CompanyTagById({ id }: { id: string | null | undefined }) {
  const name = useApp((s) => s.companies[id ?? ""]?.name ?? "");
  const color = useApp((s) => s.companies[id ?? ""]?.color ?? null);
  return <CompanyTag name={name} color={color} />;
}
