import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { clean, medOnBoard } from "./helpers";
import { limiter } from "./limits";
import { CLAIM_MS, asNeededCheck, localParts, slotState } from "./lib/rules";

/** The slot key is derived on the server from its own clock, never taken from the phone. */
function slotKey(board: Doc<"boards">, med: Doc<"meds">, time: string, now: number) {
  if (med.times.length === 0) return "";
  if (!med.times.includes(time)) throw new ConvexError("No such time for this medicine");
  return `${localParts(now, board.tz).day} ${time}`;
}

/** Why a dose may not be given right now, or null. */
async function refusal(ctx: MutationCtx, board: Doc<"boards">, med: Doc<"meds">, time: string, by: string, now: number) {
  const slot = slotKey(board, med, time, now);
  if (slot) {
    const given = await ctx.db
      .query("doses")
      .withIndex("by_med_slot", (q) => q.eq("medId", med._id).eq("slot", slot))
      .filter((q) => q.eq(q.field("undone"), false))
      .first();
    if (given) return { slot, reason: "already given" as const, other: given.by, at: given.at };
    if (slotState(time, localParts(now, board.tz).minutes) === "later") {
      return { slot, reason: "too early" as const, other: "", at: now };
    }
  } else {
    const recent = await ctx.db
      .query("doses")
      .withIndex("by_med_at", (q) => q.eq("medId", med._id).gt("at", now - 24 * 3600_000))
      .filter((q) => q.eq(q.field("undone"), false))
      .take(50);
    const check = asNeededCheck(recent.map((d) => d.at), med.minGapMin, med.maxPerDay, now);
    if (!check.ok) {
      const last = recent[recent.length - 1];
      return { slot, reason: check.reason, other: last?.by ?? "", at: check.nextAt };
    }
  }
  const claim = await activeClaim(ctx, med._id, slot, now);
  if (claim && claim.by !== by) return { slot, reason: "being given" as const, other: claim.by, at: claim.until };
  return { slot, reason: null };
}

async function activeClaim(ctx: MutationCtx, medId: Id<"meds">, slot: string, now: number) {
  const claims = await ctx.db
    .query("claims")
    .withIndex("by_med_slot", (q) => q.eq("medId", medId).eq("slot", slot))
    .take(5);
  return claims.find((c) => c.until > now) ?? null;
}

async function dropClaims(ctx: MutationCtx, medId: Id<"meds">, slot: string) {
  const claims = await ctx.db
    .query("claims")
    .withIndex("by_med_slot", (q) => q.eq("medId", medId).eq("slot", slot))
    .take(5);
  for (const c of claims) await ctx.db.delete(c._id);
}

const target = { code: v.string(), medId: v.id("meds"), time: v.string(), by: v.string() };

/** "I'm giving it now": everyone else sees the dose as taken care of for two minutes. */
export const claim = mutation({
  args: target,
  handler: async (ctx, args) => {
    const { board, med } = await medOnBoard(ctx, args.code, args.medId);
    await limiter.limit(ctx, "write", { key: board._id, throws: true });
    const by = clean(args.by, "Your name", 24);
    const now = Date.now();
    const result = await refusal(ctx, board, med, args.time, by, now);
    if (result.reason) return { ok: false as const, reason: result.reason, other: result.other, at: result.at };
    await dropClaims(ctx, med._id, result.slot);
    const claimId = await ctx.db.insert("claims", {
      boardId: board._id, medId: med._id, slot: result.slot, by, until: now + CLAIM_MS,
    });
    await ctx.scheduler.runAfter(CLAIM_MS, internal.doses.expireClaim, { claimId });
    return { ok: true as const };
  },
});

export const release = mutation({
  args: target,
  handler: async (ctx, args) => {
    const { board, med } = await medOnBoard(ctx, args.code, args.medId);
    const slot = slotKey(board, med, args.time, Date.now());
    const held = await activeClaim(ctx, med._id, slot, Date.now());
    if (held?.by === args.by.trim()) await ctx.db.delete(held._id);
  },
});

export const expireClaim = internalMutation({
  args: { claimId: v.id("claims") },
  handler: async (ctx, { claimId }) => {
    if (await ctx.db.get(claimId)) await ctx.db.delete(claimId);
  },
});

/**
 * The one write that matters. Convex runs mutations as serializable transactions, so when two
 * phones send this at once, the second one re-runs against the first one's dose and is refused.
 */
export const give = mutation({
  args: target,
  handler: async (ctx, args) => {
    const { board, med } = await medOnBoard(ctx, args.code, args.medId);
    await limiter.limit(ctx, "write", { key: board._id, throws: true });
    const by = clean(args.by, "Your name", 24);
    const now = Date.now();
    const result = await refusal(ctx, board, med, args.time, by, now);
    if (result.reason) {
      await ctx.db.insert("events", {
        boardId: board._id, at: now, by, kind: "blocked", med: med.name,
        detail: `${result.reason}${result.other ? `, ${result.other}` : ""}`,
      });
      return { ok: false as const, reason: result.reason, other: result.other, at: result.at };
    }
    await dropClaims(ctx, med._id, result.slot);
    await ctx.db.insert("doses", { boardId: board._id, medId: med._id, slot: result.slot, by, at: now, undone: false });
    await ctx.db.insert("events", { boardId: board._id, at: now, by, kind: "given", med: med.name, detail: "" });
    return { ok: true as const };
  },
});

export const undo = mutation({
  args: { code: v.string(), doseId: v.id("doses"), by: v.string() },
  handler: async (ctx, args) => {
    const dose = await ctx.db.get(args.doseId);
    if (!dose || dose.undone) return;
    const { board, med } = await medOnBoard(ctx, args.code, dose.medId);
    await limiter.limit(ctx, "write", { key: board._id, throws: true });
    const by = clean(args.by, "Your name", 24);
    await ctx.db.patch(dose._id, { undone: true });
    await ctx.db.insert("events", {
      boardId: board._id, at: Date.now(), by, kind: "undone", med: med.name, detail: `logged by ${dose.by}`,
    });
  },
});
