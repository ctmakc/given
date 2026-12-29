// What the next person has to know, worked out from the log. Pure, so it is tested without a server.
import { asNeededCheck, localParts, slotState, toMinutes } from "./rules";

type Med = { _id: string; name: string; times: string[]; minGapMin: number; maxPerDay: number };
type Dose = { medId: string; slot: string; by: string; at: number };

export function handover(meds: Med[], doses: Dose[], since: number, now: number, tz: string) {
  const { day, minutes } = localParts(now, tz);
  const slots = meds
    .flatMap((med) => med.times.map((time) => ({ med: med.name, time, id: med._id })))
    .filter(({ id, time }) => !doses.some((d) => d.medId === id && d.slot === `${day} ${time}`))
    .map(({ med, time }) => ({ med, time, state: slotState(time, minutes) }))
    .sort((a, b) => a.time.localeCompare(b.time));
  const next = slots.find((s) => s.state === "open" || s.state === "later");
  const scheduled = next ? [{ med: next.med, at: now + (toMinutes(next.time) - minutes) * 60_000, left: null }] : [];
  const asNeeded = meds
    .filter((m) => m.times.length === 0)
    .map((m) => {
      const check = asNeededCheck(doses.filter((d) => d.medId === m._id).map((d) => d.at), m.minGapMin, m.maxPerDay, now);
      return { med: m.name, at: check.ok ? now : check.nextAt, left: Math.max(0, m.maxPerDay - check.used) };
    });
  return {
    given: doses
      .filter((d) => d.at >= since)
      .sort((a, b) => a.at - b.at)
      .map((d) => ({ med: meds.find((m) => m._id === d.medId)?.name ?? "A removed medicine", by: d.by, at: d.at })),
    waiting: slots.filter((s) => s.state === "due" || s.state === "late"),
    coming: [...scheduled, ...asNeeded].sort((a, b) => a.at - b.at),
  };
}
