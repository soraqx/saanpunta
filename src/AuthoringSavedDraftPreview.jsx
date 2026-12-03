import { useMemo, useState } from 'react';
import MapCanvas from './components/MapCanvas.jsx';

export default function AuthoringSavedDraftPreview({ draft, savedAt, onBack }) {
  const [selectedPointId, setSelectedPointId] = useState(
    draft.boardingPoints[0]?.externalId ?? '',
  );
  const [tileState, setTileState] = useState('loading');
  const [retryKey, setRetryKey] = useState(0);
  const routeGeometry = useMemo(
    () => ({
      type: 'Feature',
      id: draft.shape.externalId,
      properties: {},
      geometry: {
        type: draft.shape.type,
        coordinates: draft.shape.coordinates,
      },
    }),
    [draft.shape],
  );
  const mapPoints = useMemo(
    () =>
      draft.boardingPoints.map((point) => ({
        id: point.externalId,
        name: point.name,
        kind: point.kind,
        coordinates: { lat: point.latitude, lng: point.longitude },
        order: point.order,
      })),
    [draft.boardingPoints],
  );
  const selectedPoint = draft.boardingPoints.find(
    (point) => point.externalId === selectedPointId,
  );

  return (
    <div className="authoring-saved-preview">
      <header className="saved-draft-heading">
        <div>
          <p className="saved-draft-label">Stored Convex development draft</p>
          <h2>{draft.route.name}</h2>
          <p>
            Destination sign: <strong>{draft.pattern.headsign}</strong>
          </p>
          <p className="entity-id">
            Pattern ID: {draft.pattern.externalId} · Saved{' '}
            {new Date(savedAt).toLocaleString()}
          </p>
        </div>
        <div className="saved-draft-actions">
          <span className="saved-draft-status">
            {draft.pattern.publicationStatus} · read only
          </span>
          <button
            className="button button-secondary"
            type="button"
            onClick={onBack}
          >
            Back to editing
          </button>
        </div>
      </header>

      <p className="authoring-feedback" role="status">
        This view shows data read back from Convex development. Your editable
        local copy is unchanged; return to editing to continue working.
      </p>

      <div className="authoring-layout saved-draft-layout">
        <section className="authoring-map-panel">
          <h3>Stored direction and boarding points</h3>
          <MapCanvas
            interactionMode="navigate"
            routeGeometry={routeGeometry}
            fitRouteKey={`${draft.pattern.externalId}:${draft.shape.externalId}`}
            boardingPoints={mapPoints}
            selectedPointId={selectedPointId}
            onBoardingPointSelect={setSelectedPointId}
            onTileStatus={setTileState}
            retryKey={retryKey}
          />
          <div className="saved-draft-map-status">
            <p className="map-status" role="status" aria-live="polite">
              {tileState === 'ready'
                ? 'Map tiles loaded.'
                : tileState === 'error'
                  ? 'Some map tiles could not be loaded.'
                  : 'Loading map tiles…'}
            </p>
            {tileState === 'error' && (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setTileState('loading');
                  setRetryKey((current) => current + 1);
                }}
              >
                Retry map tiles
              </button>
            )}
          </div>
        </section>

        <aside className="authoring-panel saved-draft-points">
          <h3>Boarding points in order</h3>
          <ol className="saved-draft-point-list">
            {draft.boardingPoints.map((point) => (
              <li key={`${point.externalId}-${point.order}`}>
                <button
                  type="button"
                  className="saved-draft-point"
                  aria-pressed={point.externalId === selectedPointId}
                  onClick={() => setSelectedPointId(point.externalId)}
                >
                  <span className="saved-draft-point-order">{point.order}</span>
                  <span>
                    <span className="saved-draft-point-name">{point.name}</span>
                    <span className="saved-draft-point-kind">
                      {point.kind.replace(/_/g, ' ')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {selectedPoint && (
            <section className="saved-draft-point-detail" aria-live="polite">
              <p className="saved-draft-point-kind">
                Point {selectedPoint.order} · {selectedPoint.kind.replace(/_/g, ' ')}
              </p>
              <h4>{selectedPoint.name}</h4>
              <p>
                {selectedPoint.boardingInstructions ||
                  'No boarding instructions recorded.'}
              </p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
