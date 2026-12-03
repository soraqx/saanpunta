import {
  internalMutationGeneric as internalMutation,
  internalQueryGeneric as internalQuery,
} from "convex/server";
import { v } from "convex/values";
import {
  importTransitPackage,
  inspectTransitImportImpact,
  previewDraftTransitPattern,
  publishTransitPattern,
} from "./transitImportCore.js";

const affectedPatternValidator = v.object({
  patternExternalId: v.string(),
  publicationStatus: v.union(v.literal("draft"), v.literal("published")),
  sharedRecords: v.object({
    routeExternalId: v.union(v.string(), v.null()),
    shapeExternalId: v.union(v.string(), v.null()),
    boardingPointExternalIds: v.array(v.string()),
  }),
});

export const importPackage = internalMutation({
  args: { package: v.any() },
  handler: (ctx, args) => importTransitPackage(ctx.db, args.package),
});

export const savePreparedPackage = internalMutation({
  args: {
    package: v.any(),
    expectedAffectedPatterns: v.array(affectedPatternValidator),
  },
  handler: (ctx, args) =>
    importTransitPackage(ctx.db, args.package, {
      expectedAffectedPatterns: args.expectedAffectedPatterns,
    }),
});

export const publishPattern = internalMutation({
  args: { patternExternalId: v.string() },
  handler: (ctx, args) =>
    publishTransitPattern(ctx.db, args.patternExternalId),
});

export const previewDraftPattern = internalQuery({
  args: { patternExternalId: v.string() },
  handler: (ctx, args) =>
    previewDraftTransitPattern(ctx.db, args.patternExternalId),
});

export const previewImportImpact = internalQuery({
  args: { package: v.any() },
  handler: (ctx, args) =>
    inspectTransitImportImpact(ctx.db, args.package),
});
