import { useEffect, useState } from "react";
import {
  useConvexConnectionState,
  useQuery_experimental,
} from "convex/react";
import App from "./App.jsx";
import {
  adaptPatternDetails,
  adaptPatternSummary,
  adaptRouteSummary,
  transitQueries,
} from "./transit-data-access.js";

const EMPTY_ROUTES = [];
const CONNECTION_TIMEOUT_MS = 10_000;

function queryErrorMessage(result, fallback) {
  if (result.status !== "error") return "";
  return result.error instanceof Error ? result.error.message : fallback;
}

export default function ConvexTransitApp() {
  const [selectedRouteExternalId, setSelectedRouteExternalId] = useState("");
  const [selectedPatternExternalId, setSelectedPatternExternalId] = useState("");
  const [fitRequest, setFitRequest] = useState(0);
  const [connectionTimedOut, setConnectionTimedOut] = useState(false);
  const connection = useConvexConnectionState();

  const routeListResult = useQuery_experimental({
    query: transitQueries.listPublishedRoutes,
    args: {},
  });
  const routeResult = useQuery_experimental({
    query: transitQueries.getPublishedRouteByExternalId,
    args: selectedRouteExternalId
      ? { routeExternalId: selectedRouteExternalId }
      : "skip",
  });
  const selectedRoute =
    routeResult.status === "success" ? routeResult.data : null;
  const selectedPatternIsInRoute =
    selectedRoute?.patterns.some(
      (pattern) => pattern.externalId === selectedPatternExternalId,
    ) ?? false;
  const patternResult = useQuery_experimental({
    query: transitQueries.getPublishedPatternByExternalId,
    args:
      selectedPatternExternalId && selectedPatternIsInRoute
        ? { patternExternalId: selectedPatternExternalId }
        : "skip",
  });

  const routes =
    routeListResult.status === "success"
      ? routeListResult.data ?? EMPTY_ROUTES
      : EMPTY_ROUTES;
  const routePending =
    routeListResult.status === "pending" ||
    (Boolean(selectedRouteExternalId) && routeResult.status === "pending") ||
    (selectedPatternIsInRoute && patternResult.status === "pending");

  useEffect(() => {
    if (!routePending || connection.isWebSocketConnected) {
      setConnectionTimedOut(false);
      return undefined;
    }
    const timer = window.setTimeout(
      () => setConnectionTimedOut(true),
      CONNECTION_TIMEOUT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [routePending, connection.isWebSocketConnected]);

  useEffect(() => {
    if (routeListResult.status !== "success") return;
    setSelectedRouteExternalId((current) =>
      routes.some((route) => route.externalId === current)
        ? current
        : (routes[0]?.externalId ?? ""),
    );
  }, [routeListResult.status, routes]);

  useEffect(() => {
    if (routeResult.status !== "success") return;
    if (!selectedRoute) {
      setSelectedPatternExternalId("");
      return;
    }
    setSelectedPatternExternalId((current) =>
      selectedRoute.patterns.some((pattern) => pattern.externalId === current)
        ? current
        : (selectedRoute.patterns[0]?.externalId ?? ""),
    );
  }, [routeResult.status, selectedRoute]);

  const queryError =
    queryErrorMessage(routeListResult, "Could not read published routes.") ||
    queryErrorMessage(routeResult, "Could not read this route.") ||
    queryErrorMessage(patternResult, "Could not read this route direction.");
  const connectionLost =
    connection.hasEverConnected && !connection.isWebSocketConnected;
  const unavailable = Boolean(queryError || connectionLost || connectionTimedOut);
  const routeData = adaptPatternDetails(
    patternResult.status === "success" ? patternResult.data : null,
  );
  const routePatterns = selectedRoute?.patterns ?? [];

  let status = "loading";
  if (unavailable) status = "error";
  else if (routeListResult.status === "success") {
    status = routes.length === 0 ? "empty" : "ready";
  }

  const transitData = {
    status,
    error:
      queryError ||
      (connectionLost
        ? "The Convex connection was interrupted."
        : connectionTimedOut
          ? "Convex did not respond. Check the deployment URL and connection, then retry."
          : ""),
    catalog:
      status === "ready"
        ? {
            routes: routes.map(adaptRouteSummary),
            patterns: routePatterns.map(adaptPatternSummary),
            boardingPoints: routeData?.boardingPoints ?? [],
          }
        : null,
  };
  const shapeState = !selectedPatternExternalId
    ? { status: "idle", feature: null, error: "" }
    : !selectedPatternIsInRoute
    ? { status: "idle", feature: null, error: "" }
    : unavailable
      ? { status: "error", feature: null, error: transitData.error }
      : patternResult.status === "error"
        ? {
            status: "error",
            feature: null,
            error: queryErrorMessage(
              patternResult,
              "Could not load this route direction.",
            ),
          }
        : routeData
          ? { status: "ready", feature: routeData.feature, error: "" }
          : patternResult.status === "success"
            ? {
                status: "error",
                feature: null,
                error: "This direction is no longer published.",
              }
            : { status: "loading", feature: null, error: "" };

  return (
    <App
      transitData={transitData}
      selectedRouteId={selectedRouteExternalId}
      selectedPatternId={selectedPatternExternalId}
      onRouteSelect={(routeId) => {
        setSelectedRouteExternalId(routeId);
        setSelectedPatternExternalId("");
        setFitRequest((current) => current + 1);
      }}
      onPatternSelect={(patternId) => {
        setSelectedPatternExternalId(patternId);
        setFitRequest((current) => current + 1);
      }}
      fitRouteKey={
        fitRequest > 0 && selectedPatternExternalId
          ? `${selectedPatternExternalId}:${fitRequest}`
          : null
      }
      shapeState={shapeState}
      onRetry={() => window.location.reload()}
    />
  );
}
