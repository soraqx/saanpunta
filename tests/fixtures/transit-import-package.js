export function createTransitImportPackage(overrides = {}) {
  const packageValue = {
    schemaVersion: 1,
    route: {
      externalId: "test-route",
      name: "Test-only route",
      mode: "jeepney",
      vehicleClass: "jeepney",
      evidence: "test",
      sourceRefs: ["Test fixture only"],
    },
    pattern: {
      externalId: "test-pattern",
      routeExternalId: "test-route",
      directionLabel: "Test loop",
      headsign: "Test-only sign",
      shapeExternalId: "test-shape",
      boardingPoints: [
        { pointExternalId: "test-terminal", order: 1 },
        { pointExternalId: "test-waiting-point", order: 2 },
        { pointExternalId: "test-terminal", order: 3 },
      ],
      sourceRefs: ["Test fixture only"],
      observedAt: "2026-01-15",
      notes: "Not a real route.",
      evidence: "test",
    },
    shape: {
      externalId: "test-shape",
      type: "LineString",
      coordinates: [
        [120.81, 14.84],
        [120.815, 14.845],
        [120.82, 14.85],
        [120.81, 14.84],
      ],
    },
    boardingPoints: [
      {
        externalId: "test-terminal",
        name: "Test-only terminal",
        coordinates: { latitude: 14.84, longitude: 120.81 },
        kind: "terminal",
        sourceRefs: ["Test fixture only"],
        observedAt: "2026-01-15",
        evidence: "test",
      },
      {
        externalId: "test-waiting-point",
        name: "Test-only waiting point",
        coordinates: { latitude: 14.845, longitude: 120.815 },
        kind: "informal_boarding_point",
        sourceRefs: ["Test fixture only"],
        observedAt: "2026-01-15",
        evidence: "test",
      },
    ],
  };
  return {
    ...packageValue,
    ...overrides,
  };
}
