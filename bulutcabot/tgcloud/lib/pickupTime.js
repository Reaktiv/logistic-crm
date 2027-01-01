// Pickup time as the bot writes it: always Eastern, whatever timezone the load was entered in.
const EASTERN = "America/New_York";

function when(iso, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, weekday: "short", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
    }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return { day: `${p.weekday} ${p.month} ${p.day}`, time: `${p.hour}:${p.minute}`, zone: p.timeZoneName };
}

export function pickupTimes(iso) {
  const us = when(iso, EASTERN);
  return { pickup_time: `${us.day}, ${us.time} ${us.zone}` };
}
