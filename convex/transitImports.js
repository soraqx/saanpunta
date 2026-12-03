import {
  internalMutationGeneric as internalMutation,
  internalQueryGeneric as internalQuery,
} from "convex/server";
import { v } from "convex/values";
import {
  importTransitPackage,
  previewDraftTransitPattern,
  publishTransitPattern,
} from "./transitImportCore.js";

export const importPackage = internalMutation({
  args: { package: v.any() },
  handler: (ctx, args) => importTransitPackage(ctx.db, args.package),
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
