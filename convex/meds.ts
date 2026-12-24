import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { boardByCode, clean, medOnBoard } from "./helpers";
import { limiter } from "./limits";

export const add = mutation({
  args: {
    code: v.string(),
    name: v.string(),
    note: v.string(),
    times: v.array(v.string()),
    minGapHours: v.number(),
    maxPerDay: v.number(),
  },
  handler: async (ctx, args) => {
    const board = await boardByCode(ctx, args.code);
    if (!board) throw new ConvexError("Board not found");
    await limiter.limit(ctx, "write", { key: board._id, throws: true });
    const existing = await ctx.db.query("meds").withIndex("by_board", (q) => q.eq("boardId", board._id)).take(30);
    if (existing.length >= 30) throw new ConvexError("A board holds up to 30 medicines");

    const times = [...new Set(args.times)].sort();
    if (times.length > 6 || times.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) {
      throw new ConvexError("Use up to 6 times like 08:00");
    }
    const asNeeded = times.length === 0;
    if (asNeeded && !(args.minGapHours >= 1 && args.minGapHours <= 72)) {
      throw new ConvexError("Hours between doses: 1 to 72, as written on the label");
    }
    if (asNeeded && !(Number.isInteger(args.maxPerDay) && args.maxPerDay >= 1 && args.maxPerDay <= 12)) {
      throw new ConvexError("Most doses in 24 hours: 1 to 12, as written on the label");
    }
    await ctx.db.insert("meds", {
      boardId: board._id,
      name: clean(args.name, "Medicine"),
      note: args.note.trim().slice(0, 80),
      times,
      minGapMin: asNeeded ? Math.round(args.minGapHours * 60) : 0,
      maxPerDay: asNeeded ? args.maxPerDay : 0,
      archived: false,
    });
  },
});

export const archive = mutation({
  args: { code: v.string(), medId: v.id("meds") },
  handler: async (ctx, { code, medId }) => {
    await medOnBoard(ctx, code, medId);
    await ctx.db.patch(medId, { archived: true });
  },
});
