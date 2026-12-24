// Pure dose rules shared by the server (which enforces them) and the client (which shows them).
export const EARLY_MIN = 120; // a scheduled dose can be logged up to 2 h ahead
export const LATE_MIN = 30; // after this a missing dose is shown as late
export const CLAIM_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function localParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    day: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
export const fromMinutes = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export type SlotState = "later" | "open" | "due" | "late";

export function slotState(time: string, nowMin: number): SlotState {
  const diff = nowMin - toMinutes(time);
  if (diff < -EARLY_MIN) return "later";
  if (diff < 0) return "open";
  return diff <= LATE_MIN ? "due" : "late";
}

/** As-needed medicine: may another dose be given at `now`, given earlier dose times? */
export function asNeededCheck(doseTimes: number[], minGapMin: number, maxPerDay: number, now: number) {
  const recent = doseTimes.filter((t) => t > now - DAY_MS).sort((a, b) => a - b);
  const last = recent.length ? recent[recent.length - 1] : null;
  const gapUntil = last === null ? now : last + minGapMin * 60_000;
  const capUntil = recent.length >= maxPerDay ? recent[recent.length - maxPerDay] + DAY_MS : now;
  const nextAt = Math.max(gapUntil, capUntil);
  return {
    ok: nextAt <= now,
    nextAt,
    reason: capUntil > now ? ("limit" as const) : ("too soon" as const),
    used: recent.length,
  };
}
