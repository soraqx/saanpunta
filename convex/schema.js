import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const publicationStatus = v.union(v.literal("draft"), v.literal("published"));
const evidence = v.union(
  v.literal("test"),
  v.literal("unverified"),
  v.literal("verified"),
);
const sourceRefs = v.array(v.string());
const boardingPointKind = v.union(
  v.literal("terminal"),
  v.literal("designated_stop"),
  v.literal("informal_boarding_point"),
  v.literal("landmark"),
);

export default defineSchema({
  routes: defineTable({
    externalId: v.string(),
    name: v.string(),
    mode: v.string(),
    vehicleClass: v.optional(v.string()),
    publicationStatus,
    evidence,
    sourceRefs,
    verifiedAt: v.optional(v.string()),
  })
    .index("by_external_id", ["externalId"])
    .index("by_publication", ["publicationStatus"]),
  patterns: defineTable({
    externalId: v.string(),
    routeId: v.id("routes"),
    directionLabel: v.optional(v.string()),
    headsign: v.string(),
    shapeId: v.id("shapes"),
    boardingPoints: v.array(
      v.object({
        pointId: v.id("boardingPoints"),
        order: v.number(),
      }),
    ),
    sourceRefs,
    observedAt: v.optional(v.string()),
    notes: v.optional(v.string()),
    publicationStatus,
    evidence,
  })
    .index("by_external_id", ["externalId"])
    .index("by_route", ["routeId"])
    .index("by_publication", ["publicationStatus"]),
  boardingPoints: defineTable({
    externalId: v.string(),
    name: v.string(),
    latitude: v.number(),
    longitude: v.number(),
    kind: boardingPointKind,
    boardingInstructions: v.optional(v.string()),
    sourceRefs,
    observedAt: v.optional(v.string()),
    publicationStatus,
    evidence,
  })
    .index("by_external_id", ["externalId"])
    .index("by_publication", ["publicationStatus"]),
  shapes: defineTable({
    externalId: v.string(),
    type: v.literal("LineString"),
    coordinates: v.array(v.array(v.number())),
    publicationStatus,
  })
    .index("by_external_id", ["externalId"])
    .index("by_publication", ["publicationStatus"]),
});
