import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { boardByCode, clean } from "./helpers";
import { limiter } from "./limits";

/** Hands the watch to `by`. Two people taking over at once end up with one name on every screen. */
export const take = mutation({
  args: { code: v.string(), by: v.string() },
  handler: async (ctx, args) => {
    const board = await boardByCode(ctx, args.code);
    if (!board) throw new ConvexError("This board does not exist");
    await limiter.limit(ctx, "write", { key: board._id, throws: true });
    const by = clean(args.by, "Your name", 24);
    const at = Date.now();
    const current = await ctx.db
      .query("shifts")
      .withIndex("by_board_at", (q) => q.eq("boardId", board._id))
      .order("desc")
      .first();
    if (current?.by === by) return;
    await ctx.db.insert("shifts", { boardId: board._id, by, at });
    await ctx.db.insert("events", {
      boardId: board._id, at, by, kind: "shift", med: "", detail: current ? `from ${current.by}` : "",
    });
  },
});
