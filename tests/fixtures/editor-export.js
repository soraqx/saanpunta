import { createTransitFixture } from "./transit-dataset.js";

export function createEditorExportFixture() {
  const dataset = createTransitFixture();
  const pattern = dataset.patterns[0];
  const positions = [
    [120.81, 14.84],
    [120.812, 14.842],
    [120.814, 14.844],
    [120.816, 14.846],
    [120.818, 14.848],
  ];
  const boardablePoints = positions.map(([lng, lat], index) => ({
    id: `fixture-stop-${index + 1}`,
    name: `Illustrative stop ${index + 1}`,
    kind: index === 2 ? "designated_stop" : "informal_boarding_point",
    coordinates: { lat, lng },
    ...(index < 4 ? { observedAt: `2026-01-${String(15 + index).padStart(2, "0")}` } : {}),
    sourceRefs: index === 4 ? [] : ["Test fixture only"],
  }));
  dataset.boardingPoints = [
    ...boardablePoints,
    {
      id: "fixture-landmark-one",
      name: "Illustrative landmark one",
      kind: "landmark",
      coordinates: { lat: 14.84, lng: 120.81 },
      sourceRefs: ["Test fixture only"],
    },
    {
      id: "fixture-landmark-two",
      name: "Illustrative landmark two",
      kind: "landmark",
      coordinates: { lat: 14.85, lng: 120.82 },
      sourceRefs: ["Test fixture only"],
    },
  ];
  pattern.boardingPoints = boardablePoints.map((point, index) => ({
    pointId: point.id,
    order: index + 1,
  }));
  dataset.patterns[1].boardingPoints = [
    { pointId: boardablePoints[0].id, order: 1 },
  ];
  pattern.sourceRefs = [];
  delete pattern.observedAt;
  dataset.routes[0].notes = "Test route note that the Convex schema cannot store.";
  return dataset;
}
