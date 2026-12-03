import { queryGeneric as query } from "convex/server";
import { v } from "convex/values";
import {
  getPublishedPattern,
  getPublishedRoute,
  listPublishedRouteSummaries,
} from "./transitQueries.js";

export const listPublishedRoutes = query({
  args: {},
  handler: (ctx) => listPublishedRouteSummaries(ctx),
});

export const getPublishedRouteByExternalId = query({
  args: { routeExternalId: v.string() },
  handler: (ctx, args) => getPublishedRoute(ctx, args.routeExternalId),
});

export const getPublishedPatternByExternalId = query({
  args: { patternExternalId: v.string() },
  handler: (ctx, args) => getPublishedPattern(ctx, args.patternExternalId),
});
