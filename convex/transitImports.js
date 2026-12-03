import { internalMutationGeneric as internalMutation } from "convex/server";
import { v } from "convex/values";
import {
  importTransitPackage,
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
