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

export type DriverStatus = Database["public"]["Enums"]["driver_status"];
export type LoadStatus = Database["public"]["Enums"]["load_status"];

export const DRIVER_STATUSES: { value: DriverStatus; label: string }[] = [
  { value: "ready", label: "Ready" },
  { value: "sleep", label: "Sleep" },
  { value: "ready_today", label: "Ready Today" },
  { value: "on_the_way", label: "On the way" },
  { value: "covered", label: "Covered" },
  { value: "not_ready", label: "Not Ready" },
  { value: "home", label: "Home" },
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
