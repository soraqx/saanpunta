export function createTransitFixture() {
  return {
    routes: [
      {
        id: 'fixture-route',
        name: 'Illustrative route (test fixture)',
        mode: 'jeepney',
        vehicleClass: 'jeepney',
        patternIds: ['fixture-outbound', 'fixture-return'],
        verificationStatus: 'in_review',
        sourceRefs: ['Test fixture only; not a real service'],
      },
    ],
    patterns: [
      {
        id: 'fixture-outbound',
        routeId: 'fixture-route',
        headsign: 'Illustrative outbound',
        shapeId: 'fixture-shape-outbound',
        boardingPoints: [{ pointId: 'fixture-terminal', order: 1 }],
        observedAt: '2026-01-15',
        notes: 'Illustrative geometry for tests only.',
        sourceRefs: ['Test fixture only'],
      },
      {
        id: 'fixture-return',
        routeId: 'fixture-route',
        headsign: 'Illustrative return',
        shapeId: 'fixture-shape-return',
        boardingPoints: [{ pointId: 'fixture-terminal', order: 1 }],
        observedAt: '2026-01-16',
        notes: 'Independently authored illustrative geometry.',
        sourceRefs: ['Test fixture only'],
      },
    ],
    boardingPoints: [
      {
        id: 'fixture-terminal',
        name: 'Illustrative shared terminal',
        kind: 'terminal',
        coordinates: { lat: 14.84, lng: 120.81 },
        boardingInstructions: 'Illustrative note.',
        observedAt: '2026-01-15',
        sourceRefs: ['Test fixture only'],
      },
    ],
    shapes: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'fixture-shape-outbound',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [120.81, 14.84],
              [120.82, 14.85],
              [120.83, 14.86],
            ],
          },
        },
        {
          type: 'Feature',
          id: 'fixture-shape-return',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [120.81, 14.84],
              [120.82, 14.84],
              [120.84, 14.85],
            ],
          },
        },
      ],
    },
  };
}
