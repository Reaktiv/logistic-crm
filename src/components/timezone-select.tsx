"use client";

import { NativeSelect } from "@/components/native-select";
import { TIMEZONES, ZONE_COLOR } from "@/lib/types";
import { cn } from "@/lib/utils";

const zoneStyle = (tz: string): React.CSSProperties | undefined =>
  ZONE_COLOR[tz] ? { backgroundColor: ZONE_COLOR[tz], borderColor: "transparent", color: "#171717" } : undefined;

/** Timezone choice in the same colours as the clocks above the board. */
export function TimezoneSelect({ value, className, ...props }: Omit<React.ComponentProps<"select">, "value"> & { value: string }) {
  const zones: readonly { label: string; value: string }[] = TIMEZONES.some((t) => t.value === value)
    ? TIMEZONES
    : [...TIMEZONES, { label: value, value }];
  return (
    <NativeSelect className={cn("color-select font-semibold", className)} style={zoneStyle(value)} value={value} {...props}>
      {zones.map((t) => (
        <option key={t.value} value={t.value} className="border-neutral-300 bg-white text-neutral-900" style={zoneStyle(t.value)}>
          {t.label}
        </option>
      ))}
    </NativeSelect>
  );
}
