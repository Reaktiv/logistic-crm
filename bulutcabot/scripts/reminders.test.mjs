// node --test scripts/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const load = (name) =>
  import(`data:text/javascript,${encodeURIComponent(readFileSync(new URL(`../tgcloud/lib/${name}.js`, import.meta.url), "utf8"))}`);
const r = await load("reminders");
const { pickupTimes } = await load("pickupTime");

// Runs the every-minute job up to the pickup and returns [minutes left when sent, reminder].
function simulate({ from, list = r.DEFAULT_MINUTES, second = 20 }) {
  const pickup = 1_800_000_000;
  const sent = new Map();
  for (let left = from; left >= -5; left--) {
    const now = pickup - left * 60 + second;
    const m = r.dueReminder(pickup, list, now);
    if (m !== null && !sent.has(m)) sent.set(m, left);
  }
  return [...sent].map(([m, left]) => [left, m]);
}

test("90, 60, 30 and 15 minutes before pickup, once each", () => {
  for (const second of [0, 20, 59]) {
    assert.deepEqual(simulate({ from: 200, second }), [[90, 90], [60, 60], [30, 30], [15, 15]]);
  }
});
test("a load booked late gets the reminder it is already past at once, then the rest", () => {
  assert.deepEqual(simulate({ from: 80 }), [[80, 90], [60, 60], [30, 30], [15, 15]]);
  assert.deepEqual(simulate({ from: 50 }), [[50, 60], [30, 30], [15, 15]]);
  assert.deepEqual(simulate({ from: 40 }), [[40, 60], [30, 30], [15, 15]]);
  assert.deepEqual(simulate({ from: 7 }), [[7, 15]]);
  assert.deepEqual(simulate({ from: 0, second: 1 }), []);
});
test("a late reminder shows the real time left", () => {
  const pickup = 1_800_000_000;
  assert.equal(r.minutesToShow(pickup, 60, pickup - 40 * 60), 40);
  assert.equal(r.minutesToShow(pickup, 60, pickup - 59 * 60), 60);
});
test("custom times", () => {
  assert.deepEqual(simulate({ from: 200, list: [120, 45, 5] }), [[120, 120], [45, 45], [5, 5]]);
  assert.deepEqual(simulate({ from: 200, list: [] }), []);
});
test("switching a time on and off", () => {
  assert.deepEqual(r.toggleMinutes([90, 60, 30, 15], 45), [90, 60, 45, 30, 15]);
  assert.deepEqual(r.toggleMinutes([90, 60, 30, 15], 60), [90, 30, 15]);
  assert.deepEqual([0, -5, 45, 5000, "20", "x"].map(r.clampMinutes), [1, 1, 45, 1440, 20, 1]);
});
test("labels", () => {
  assert.deepEqual([90, 60, 15].map(r.formatMinutes), ["1 soat 30 daqiqa", "1 soat", "15 daqiqa"]);
});
test("pickup time is written in Eastern, winter and summer", () => {
  // 21:00 Pacific, 22:00 Mountain, 23:00 Central = midnight Eastern, the next day
  assert.deepEqual(pickupTimes("2026-12-31T21:00:00-08:00"), { pickup_time: "Fri Jan 1, 00:00 EST" });
  for (const same of ["2026-12-31T22:00:00-07:00", "2026-12-31T23:00:00-06:00"]) {
    assert.deepEqual(pickupTimes(same), pickupTimes("2026-12-31T21:00:00-08:00"));
  }
  assert.equal(pickupTimes("2026-07-10T12:00:00-07:00").pickup_time, "Fri Jul 10, 15:00 EDT");
});
