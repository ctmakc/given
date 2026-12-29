import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { boardByCode, clean } from "./helpers";
import { limiter } from "./limits";
import { fromMinutes, localParts } from "./lib/rules";

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
// Convex seeds Math.random per mutation; 16 characters make a board link impractical to guess.
const newCode = () =>
  Array.from({ length: 16 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");

async function insertBoard(ctx: MutationCtx, person: string, tz: string, demo: boolean) {
  await limiter.limit(ctx, "newBoard", { throws: true });
  try {
    localParts(Date.now(), tz);
  } catch {
    throw new ConvexError("Unknown time zone");
  }
  const code = newCode();
  const boardId = await ctx.db.insert("boards", { code, person, tz, demo });
  return { code, boardId };
}

export const create = mutation({
  args: { person: v.string(), tz: v.string() },
  handler: async (ctx, args) => {
    const { code } = await insertBoard(ctx, clean(args.person, "Name"), args.tz, false);
    return code;
  },
});

/** A private throwaway board with invented data, so every visitor gets a clean one. */
export const createDemo = mutation({
  args: { tz: v.string() },
  handler: async (ctx, { tz }) => {
    const { code, boardId } = await insertBoard(ctx, "Nana Rose", tz, true);
    const now = Date.now();
    const { day, minutes } = localParts(now, tz);
    const at = (offset: number) => fromMinutes(Math.min(1439, Math.max(0, minutes + offset)));
    const med = (name: string, note: string, times: string[], minGapMin = 0, maxPerDay = 0) =>
      ctx.db.insert("meds", { boardId, name, note, times, minGapMin, maxPerDay, archived: false });

    const thyroidTime = at(-150);
    const thyroid = await med("Thyroid tablet", "1 tablet, before food", [thyroidTime]);
    await med("Blood pressure", "1 tablet with water", [at(-5), at(300)]);
    await med("Vitamin D", "1 capsule with a meal", [at(-75)]);
    const pain = await med("Pain relief", "Only if she asks", [], 360, 4);

    const seed = async (medId: Id<"meds">, name: string, slot: string, by: string, ago: number) => {
      const when = now - ago * 60_000;
      await ctx.db.insert("doses", { boardId, medId, slot, by, at: when, undone: false });
      await ctx.db.insert("events", { boardId, at: when, by, kind: "given", med: name, detail: "" });
    };
    await seed(thyroid, "Thyroid tablet", `${day} ${thyroidTime}`, "Olena", Math.min(140, minutes));
    await seed(pain, "Pain relief", "", "Sam", 130);
    await ctx.db.insert("shifts", { boardId, by: "Olena", at: now - Math.min(150, minutes) * 60_000 });
    return code;
  },
});

export const get = query({
  // `since` is rounded by the client so the query stays cached between renders.
  args: { code: v.string(), since: v.number() },
  handler: async (ctx, { code, since }) => {
    const board = await boardByCode(ctx, code);
    if (!board) return null;
    const boardId = board._id;
    const [meds, doses, claims, shift, events] = await Promise.all([
      ctx.db.query("meds").withIndex("by_board", (q) => q.eq("boardId", boardId)).take(30),
      ctx.db
        .query("doses")
        .withIndex("by_board_at", (q) => q.eq("boardId", boardId).gte("at", since))
        .order("desc")
        .take(200),
      ctx.db.query("claims").withIndex("by_board", (q) => q.eq("boardId", boardId)).take(30),
      ctx.db
        .query("shifts")
        .withIndex("by_board_at", (q) => q.eq("boardId", boardId))
        .order("desc")
        .first(),
      ctx.db
        .query("events")
        .withIndex("by_board_at", (q) => q.eq("boardId", boardId))
        .order("desc")
        .take(20),
    ]);
    return {
      person: board.person,
      tz: board.tz,
      demo: board.demo,
      meds: meds.filter((m) => !m.archived),
      doses: doses.filter((d) => !d.undone),
      claims,
      shift,
      events,
    };
  },
});

export const remove = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const board = await boardByCode(ctx, code);
    if (board) await ctx.scheduler.runAfter(0, internal.boards.purge, { boardId: board._id });
    if (board) await ctx.db.patch(board._id, { code: "" });
  },
});

/** Deletes a board and its rows in bounded batches. */
export const purge = internalMutation({
  args: { boardId: v.id("boards") },
  handler: async (ctx, { boardId }) => {
    const rows = [
      ...(await ctx.db.query("events").withIndex("by_board_at", (q) => q.eq("boardId", boardId)).take(200)),
      ...(await ctx.db.query("doses").withIndex("by_board_at", (q) => q.eq("boardId", boardId)).take(200)),
      ...(await ctx.db.query("shifts").withIndex("by_board_at", (q) => q.eq("boardId", boardId)).take(200)),
      ...(await ctx.db.query("claims").withIndex("by_board", (q) => q.eq("boardId", boardId)).take(200)),
      ...(await ctx.db.query("meds").withIndex("by_board", (q) => q.eq("boardId", boardId)).take(200)),
    ];
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length) await ctx.scheduler.runAfter(0, internal.boards.purge, { boardId });
    else if (await ctx.db.get(boardId)) await ctx.db.delete(boardId);
  },
});

export const sweepDemos = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db
      .query("boards")
      .withIndex("by_demo", (q) => q.eq("demo", true).lt("_creationTime", Date.now() - 24 * 3600_000))
      .take(50);
    for (const board of old) await ctx.scheduler.runAfter(0, internal.boards.purge, { boardId: board._id });
  },
});
