import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  boards: defineTable({
    code: v.string(),
    person: v.string(),
    tz: v.string(),
    demo: v.boolean(),
  })
    .index("by_code", ["code"])
    .index("by_demo", ["demo"]),
  meds: defineTable({
    boardId: v.id("boards"),
    name: v.string(),
    note: v.string(),
    times: v.array(v.string()), // "08:00"; empty means "only when needed"
    minGapMin: v.number(),
    maxPerDay: v.number(),
    archived: v.boolean(),
  }).index("by_board", ["boardId"]),
  doses: defineTable({
    boardId: v.id("boards"),
    medId: v.id("meds"),
    slot: v.string(), // "2026-12-24 08:00", or "" for as-needed doses
    by: v.string(),
    at: v.number(),
    undone: v.boolean(),
  })
    .index("by_board_at", ["boardId", "at"])
    .index("by_med_slot", ["medId", "slot"])
    .index("by_med_at", ["medId", "at"]),
  claims: defineTable({
    boardId: v.id("boards"),
    medId: v.id("meds"),
    slot: v.string(),
    by: v.string(),
    until: v.number(),
  })
    .index("by_med_slot", ["medId", "slot"])
    .index("by_board", ["boardId"]),
  // Who is looking after the person; the newest row is the current shift.
  shifts: defineTable({
    boardId: v.id("boards"),
    by: v.string(),
    at: v.number(),
  }).index("by_board_at", ["boardId", "at"]),
  events: defineTable({
    boardId: v.id("boards"),
    at: v.number(),
    by: v.string(),
    kind: v.union(v.literal("given"), v.literal("blocked"), v.literal("undone"), v.literal("shift")),
    med: v.string(),
    detail: v.string(),
  }).index("by_board_at", ["boardId", "at"]),
});
