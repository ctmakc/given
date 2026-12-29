/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { handover } from "../convex/lib/handover";
import { asNeededCheck, localParts, slotState } from "../convex/lib/rules";
import schema from "../convex/schema";
import { scrub } from "../src/scrub";

const modules = import.meta.glob("../convex/**/*.{ts,js}");
const NOON = Date.parse("2026-12-24T17:00:00Z"); // 12:00 in Toronto

async function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const code = await t.mutation(api.boards.create, { person: "Mum", tz: "America/Toronto" });
  await t.mutation(api.meds.add, { code, name: "Morning", note: "", times: ["08:00", "20:00"], minGapHours: 0, maxPerDay: 0 });
  await t.mutation(api.meds.add, { code, name: "Pain", note: "", times: [], minGapHours: 6, maxPerDay: 2 });
  const board = (await t.query(api.boards.get, { code, since: 0 }))!;
  const [morning, pain] = board.meds;
  return { t, code, morning: morning._id, pain: pain._id };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOON); });
afterEach(() => vi.useRealTimers());

describe("one dose, however many phones", () => {
  test("two taps sent together log one dose and record the refusal", async () => {
    const { t, code, morning } = await setup();
    const args = { code, medId: morning, time: "08:00" };
    const results = await Promise.all([
      t.mutation(api.doses.give, { ...args, by: "Olena" }),
      t.mutation(api.doses.give, { ...args, by: "Sam" }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const board = (await t.query(api.boards.get, { code, since: 0 }))!;
    expect(board.doses).toHaveLength(1);
    expect(board.events.map((e) => e.kind).sort()).toEqual(["blocked", "given"]);
  });

  test("a claim holds the dose for others and lapses after two minutes", async () => {
    const { t, code, morning } = await setup();
    const args = { code, medId: morning, time: "08:00" };
    expect((await t.mutation(api.doses.claim, { ...args, by: "Olena" })).ok).toBe(true);
    expect(await t.mutation(api.doses.give, { ...args, by: "Sam" })).toMatchObject({ ok: false, reason: "being given" });
    vi.advanceTimersByTime(2 * 60_000 + 1);
    await t.finishInProgressScheduledFunctions();
    expect((await t.mutation(api.doses.give, { ...args, by: "Sam" })).ok).toBe(true);
  });

  test("an evening dose cannot be logged at noon, and undo reopens a slot", async () => {
    const { t, code, morning } = await setup();
    expect(await t.mutation(api.doses.give, { code, medId: morning, time: "20:00", by: "Sam" })).toMatchObject({ ok: false, reason: "too early" });
    await t.mutation(api.doses.give, { code, medId: morning, time: "08:00", by: "Sam" });
    const [dose] = (await t.query(api.boards.get, { code, since: 0 }))!.doses;
    await t.mutation(api.doses.undo, { code, doseId: dose._id, by: "Sam" });
    expect((await t.mutation(api.doses.give, { code, medId: morning, time: "08:00", by: "Olena" })).ok).toBe(true);
  });

  test("as-needed doses respect the gap and the 24 h maximum", async () => {
    const { t, code, pain } = await setup();
    const args = { code, medId: pain, time: "", by: "Olena" };
    expect((await t.mutation(api.doses.give, args)).ok).toBe(true);
    expect(await t.mutation(api.doses.give, args)).toMatchObject({ ok: false, reason: "too soon" });
    vi.setSystemTime(NOON + 7 * 3600_000);
    expect((await t.mutation(api.doses.give, args)).ok).toBe(true);
    vi.setSystemTime(NOON + 14 * 3600_000);
    expect(await t.mutation(api.doses.give, args)).toMatchObject({ ok: false, reason: "limit" });
  });

  test("a medicine cannot be touched through another board's link", async () => {
    const { t, morning } = await setup();
    const other = await t.mutation(api.boards.create, { person: "Dad", tz: "America/Toronto" });
    await expect(t.mutation(api.doses.give, { code: other, medId: morning, time: "08:00", by: "X" })).rejects.toThrow();
  });

  test("taking over changes the watch for everyone, once, and is logged", async () => {
    const { t, code } = await setup();
    await t.mutation(api.shifts.take, { code, by: "Olena" });
    vi.setSystemTime(NOON + 60_000);
    await t.mutation(api.shifts.take, { code, by: "Sam" });
    await t.mutation(api.shifts.take, { code, by: "Sam" });
    const board = (await t.query(api.boards.get, { code, since: 0 }))!;
    expect(board.shift).toMatchObject({ by: "Sam", at: NOON + 60_000 });
    expect(board.events.map((e) => e.detail)).toEqual(["from Olena", ""]);
  });

  test("the handover lists what waits, what was given on this watch and what is next", async () => {
    const { t, code, pain } = await setup();
    await t.mutation(api.doses.give, { code, medId: pain, time: "", by: "Olena" });
    const board = (await t.query(api.boards.get, { code, since: 0 }))!;
    const at = board.doses[0].at;
    const h = handover(board.meds, board.doses, at, at, board.tz);
    expect(h.waiting).toEqual([{ med: "Morning", time: "08:00", state: "late" }]);
    expect(h.given).toEqual([{ med: "Pain", by: "Olena", at }]);
    expect(h.coming).toEqual([
      { med: "Pain", at: at + 6 * 3600_000, left: 1 },
      { med: "Morning", at: at + 8 * 3600_000, left: null },
    ]);
    expect(handover(board.meds, board.doses, at + 1, at, board.tz).given).toEqual([]);
  });

  test("deleting a board removes its rows", async () => {
    const { t, code } = await setup();
    await t.mutation(api.shifts.take, { code, by: "Sam" });
    await t.mutation(api.boards.remove, { code });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => [...(await ctx.db.query("boards").collect()), ...(await ctx.db.query("meds").collect()), ...(await ctx.db.query("shifts").collect())]);
    expect(left).toHaveLength(0);
  });

  test("the demo board is seeded with a late dose and one given", async () => {
    const t = convexTest(schema, modules);
    rateLimiter.register(t);
    const code = await t.mutation(api.boards.createDemo, { tz: "America/Toronto" });
    const board = (await t.query(api.boards.get, { code, since: 0 }))!;
    expect(board.meds).toHaveLength(4);
    expect(board.doses).toHaveLength(2);
  });
});

describe("rules", () => {
  test("local day and slot states", () => {
    expect(localParts(NOON, "America/Toronto")).toEqual({ day: "2026-12-24", minutes: 720 });
    expect(["20:00", "13:00", "11:45", "08:00"].map((s) => slotState(s, 720))).toEqual(["later", "open", "due", "late"]);
    expect(asNeededCheck([], 360, 4, NOON).ok).toBe(true);
  });

  test("board codes never reach Sentry", () => {
    const sent = scrub({ url: "https://x.convex.site/#/b/abcdefgh23456789", args: { code: "abcdefgh23456789" } });
    expect(JSON.stringify(sent)).not.toContain("abcdefgh23456789");
  });
});
