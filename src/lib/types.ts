import type { Database } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];

export type Settings = Tables["settings"]["Row"];
export type Company = Tables["companies"]["Row"];
export type Dispatcher = Tables["dispatchers"]["Row"];
export type DriverRow = Tables["drivers"]["Row"];
/** Driver as shown on the board: table row + this week's gross from v_driver_board. */
export type Driver = DriverRow & { current_week_gross: number };
export type Load = Tables["loads"]["Row"];
export type DispatcherWeek = Database["public"]["Views"]["v_dispatcher_week"]["Row"];

/** A board status (Settings -> Statuses). drivers.status holds its `key`. */
export type DriverStatusDef = Tables["driver_statuses"]["Row"];
export type LoadStatus = Database["public"]["Enums"]["load_status"];

/** Pill colours for a status: the chosen background + a readable text colour of the same hue. */
export function statusPillStyle(color: string | null | undefined): { backgroundColor: string; color: string } {
  const bg = color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#e5e5e5";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 140; // perceived brightness
  return {
    backgroundColor: bg,
    color: dark ? `color-mix(in srgb, ${bg} 14%, white)` : `color-mix(in srgb, ${bg} 32%, black)`,
  };
}

/** The colours offered for a status in Settings (any other colour can be picked too). */
export const STATUS_COLORS = [
  "#ff0000", "#5a3286", "#473822", "#0a53a8", "#11734b", "#ffe5a0", "#bfe1f6",
  "#ea580c", "#db2777", "#0891b2", "#65a30d", "#475569", "#d4edbc", "#e5e5e5",
];

export const LOAD_STATUSES: { value: LoadStatus; label: string }[] = [
  { value: "booked", label: "Booked" },
  { value: "in_transit", label: "In transit" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "rejected", label: "Rejected" },
  { value: "removed", label: "Removed" },
  { value: "tonu", label: "TONU" },
];

/** One colour per load status (Loads table badge, Edit load form). */
export const LOAD_STATUS_STYLE: Record<LoadStatus, string> = {
  booked: "border-blue-300 bg-blue-100 text-blue-800",
  in_transit: "border-amber-300 bg-amber-100 text-amber-800",
  delivered: "border-green-300 bg-green-100 text-green-800",
  cancelled: "border-neutral-300 bg-neutral-200 text-neutral-600",
  rejected: "border-red-300 bg-red-100 text-red-800",
  removed: "border-neutral-300 bg-neutral-200 text-neutral-600",
  tonu: "border-neutral-300 bg-neutral-200 text-neutral-600",
};

/** Same rule as load_counts() in the database: these loads are left out of every total. */
export const loadCounts = (status: LoadStatus) => status !== "cancelled" && status !== "rejected" && status !== "removed";

/** Timezone choices offered in forms (label -> IANA zone). */
export const TIMEZONES = [
  { label: "EST", value: "America/New_York" },
  { label: "CST", value: "America/Chicago" },
  { label: "MST", value: "America/Denver" },
  { label: "PST", value: "America/Los_Angeles" },
] as const;

/** The office's own time, shown next to the US clocks. */
export const UZB_ZONE = "Asia/Tashkent";

/** The colours time-zone maps usually use: Pacific blue, Mountain coral, Central yellow, Eastern teal. */
export const ZONE_COLOR: Record<string, string> = {
  "America/Los_Angeles": "#0ea5cf",
  "America/Denver": "#ff8272",
  "America/Chicago": "#ecc35c",
  "America/New_York": "#2ebfa9",
  [UZB_ZONE]: "#b9a2f5",
};
