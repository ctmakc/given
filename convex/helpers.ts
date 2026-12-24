import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";

export function clean(value: string, label: string, max = 40) {
  const out = value.trim().replace(/\s+/g, " ");
  if (!out) throw new ConvexError(`${label} is empty`);
  if (out.length > max) throw new ConvexError(`${label} is longer than ${max} characters`);
  return out;
}

export async function boardByCode(ctx: QueryCtx, code: string) {
  if (!code) return null;
  return await ctx.db.query("boards").withIndex("by_code", (q) => q.eq("code", code)).unique();
}

export async function medOnBoard(ctx: QueryCtx, code: string, medId: Id<"meds">) {
  const board = await boardByCode(ctx, code);
  const med = await ctx.db.get(medId);
  if (!board || !med || med.boardId !== board._id || med.archived) {
    throw new ConvexError("This medicine is not on this board");
  }
  return { board, med };
}
