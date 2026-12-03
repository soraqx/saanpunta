import { useEffect, useMemo, useRef, useState } from 'react';
import MapCanvas from './components/MapCanvas.jsx';
import './draft-preview.css';

const initialPatternId =
  new URLSearchParams(window.location.search).get('patternId')?.trim() ?? '';

function toFeature(shape) {
  if (!shape) return null;
  return {
    type: 'Feature',
    id: shape.externalId,
    properties: {},
    geometry: {
      type: shape.type,
      coordinates: shape.coordinates,
    },
  };
}

export default function DraftPreviewApp() {
  const [patternId, setPatternId] = useState(initialPatternId);
  const [draft, setDraft] = useState(null);
  const [loadState, setLoadState] = useState(
    initialPatternId ? 'loading' : 'idle',
  );
  const [loadError, setLoadError] = useState('');
  const [selectedPointId, setSelectedPointId] = useState('');
  const [tileState, setTileState] = useState('loading');
  const [tileRetryKey, setTileRetryKey] = useState(0);
  const [fitRequestKey, setFitRequestKey] = useState(0);
  const requestSequence = useRef(0);
  const activeRequest = useRef(null);

  async function loadDraft(externalId) {
    const normalizedId = externalId.trim();
    if (!normalizedId) {
      setLoadError('Enter the draft pattern ID to load its map.');
      setLoadState('error');
      return;
    }

    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const requestId = ++requestSequence.current;
    setPatternId(normalizedId);
    setDraft(null);
    setLoadError('');
    setLoadState('loading');

    const url = new URL(window.location.href);
    url.searchParams.set('patternId', normalizedId);
    window.history.replaceState({}, '', url);

    try {
      const endpoint = new URL(
        '/__local/transit/draft-preview',
        window.location.origin,
      );
      endpoint.searchParams.set('patternExternalId', normalizedId);
      const response = await fetch(endpoint, { signal: controller.signal });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'The draft preview request failed.');
      }
      if (requestSequence.current !== requestId) return;

      setDraft(result);
      setSelectedPointId(result.boardingPoints[0]?.externalId ?? '');
      setFitRequestKey(requestId);
      setLoadState('ready');
    } catch (error) {
      if (controller.signal.aborted || requestSequence.current !== requestId) {
        return;
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Could not load this development draft.',
      );
      setLoadState('error');
    }
  }

  useEffect(() => {
    if (initialPatternId) void loadDraft(initialPatternId);
    return () => activeRequest.current?.abort();
  }, []);

  const routeGeometry = useMemo(
    () => toFeature(draft?.shape),
    [draft?.shape],
  );
  const boardingPoints = draft?.boardingPoints ?? [];
  const selectedPoint = boardingPoints.find(
    (point) => point.externalId === selectedPointId,
  );
  const mapPoints = useMemo(
    () =>
      boardingPoints.map((point) => ({
        id: point.externalId,
        name: point.name,
        kind: point.kind,
        coordinates: {
          lat: point.latitude,
          lng: point.longitude,
        },
        boardingInstructions: point.boardingInstructions,
        order: point.order,
      })),
    [boardingPoints],
  );
  const mapStatusMessage = {
    loading: 'Loading map tiles…',
    ready: 'Map tiles loaded.',
    error: 'Some map tiles could not be loaded.',
  }[tileState];

  function submitPattern(event) {
    event.preventDefault();
    void loadDraft(patternId);
  }

  return (
    <div className="app-shell draft-preview-shell">
      <header className="topbar">
        <p className="site-context">Transit maintainer preview</p>
        <p className="preview-label">Local development only</p>
      </header>

      <main>
        <section className="page-intro" aria-labelledby="draft-preview-title">
          <h1 id="draft-preview-title">Draft route preview</h1>
          <p>
            This page reads unpublished route data from the configured Convex
            development deployment. It is not part of the production site.
          </p>
        </section>

        <form
          className="draft-preview-load-form"
          onSubmit={submitPattern}
          aria-label="Select a draft pattern"
        >
          <div className="draft-preview-field">
            <label htmlFor="draft-pattern-id">Draft pattern ID</label>
            <input
              id="draft-pattern-id"
              name="patternId"
              autoComplete="off"
              value={patternId}
              onChange={(event) => setPatternId(event.target.value)}
              placeholder="Paste a stable pattern ID"
            />
          </div>
          <button
            className="button button-primary"
            type="submit"
            disabled={loadState === 'loading'}
          >
            {loadState === 'loading' ? 'Loading draft…' : 'Load draft'}
          </button>
        </form>

        {loadState === 'idle' && (
          <p className="draft-preview-message" role="status">
            Enter a draft pattern ID, or open this page with a{' '}
            <code>?patternId=…</code> query to load a draft.
          </p>
        )}
        {loadState === 'loading' && (
          <p className="draft-preview-message" role="status" aria-live="polite">
            Reading the draft from Convex development…
          </p>
        )}
        {loadState === 'error' && (
          <p className="draft-preview-message is-error" role="alert">
            {loadError}
          </p>
        )}

        {draft && routeGeometry && (
          <section
            className="draft-preview-layout"
            aria-label={`${draft.route.name}, ${draft.pattern.headsign}`}
          >
            <section className="map-sheet draft-preview-map-panel">
              <header className="draft-preview-route-heading">
                <div>
                  <p className="draft-preview-state">Development draft</p>
                  <h2>{draft.route.name}</h2>
                  <p className="draft-preview-headsign">
                    Destination sign: <strong>{draft.pattern.headsign}</strong>
                  </p>
                </div>
                <span className="draft-preview-pattern-status">
                  {draft.pattern.publicationStatus}
                </span>
              </header>

              <dl className="draft-preview-evidence">
                <div>
                  <dt>Route evidence</dt>
                  <dd>{draft.route.evidence}</dd>
                </div>
                <div>
                  <dt>Direction evidence</dt>
                  <dd>{draft.pattern.evidence}</dd>
                </div>
                <div>
                  <dt>Boarding points</dt>
                  <dd>{boardingPoints.length}</dd>
                </div>
              </dl>

              {draft.route.evidence === 'verified' &&
                draft.route.sourceRefs.length === 0 && (
                  <p className="draft-preview-warning" role="note">
                    The route is marked verified, but has no source references.
                  </p>
                )}

              <MapCanvas
                routeGeometry={routeGeometry}
                fitRouteKey={`${draft.pattern.externalId}:${draft.shape.externalId}:${fitRequestKey}`}
                boardingPoints={mapPoints}
                selectedPointId={selectedPointId}
                retryKey={tileRetryKey}
                onTileStatus={setTileState}
                onBoardingPointSelect={setSelectedPointId}
              />
              <div className="map-feedback">
                <p className="map-status" role="status" aria-live="polite">
                  {mapStatusMessage}
                </p>
                {tileState === 'error' && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => {
                      setTileState('loading');
                      setTileRetryKey((current) => current + 1);
                    }}
                  >
                    Retry map tiles
                  </button>
                )}
              </div>
              <p className="map-instructions" id="map-instructions">
                Select a numbered marker or a stop in the ordered list to see
                its name and recorded boarding instructions.
              </p>
              <ul className="map-legend" aria-label="Draft map legend">
                <li>
                  <span className="legend-mark legend-route" aria-hidden="true" />
                  Direction shape
                </li>
                <li>
                  <span
                    className="legend-mark legend-boarding"
                    aria-hidden="true"
                  />
                  Ordered boarding point
                </li>
              </ul>
            </section>

            <aside className="draft-preview-stops-panel">
              <h2>Boarding points in order</h2>
              <ol className="draft-preview-stop-list">
                {boardingPoints.map((point) => (
                  <li key={`${point.externalId}-${point.order}`}>
                    <button
                      type="button"
                      className="draft-preview-stop"
                      aria-pressed={point.externalId === selectedPointId}
                      onClick={() => setSelectedPointId(point.externalId)}
                    >
                      <span className="draft-preview-stop-order">
                        {point.order}
                      </span>
                      <span className="draft-preview-stop-copy">
                        <span className="draft-preview-stop-name">
                          {point.name}
                        </span>
                        <span className="draft-preview-stop-kind">
                          {point.kind.replace(/_/g, ' ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>

              {selectedPoint && (
                <section
                  className="draft-preview-selected-point"
                  aria-live="polite"
                  aria-labelledby="selected-draft-point"
                >
                  <p className="draft-preview-detail-label">
                    Point {selectedPoint.order}
                  </p>
                  <h3 id="selected-draft-point">{selectedPoint.name}</h3>
                  <p className="draft-preview-stop-kind">
                    {selectedPoint.kind.replace(/_/g, ' ')}
                  </p>
                  <p className="draft-preview-instructions">
                    {selectedPoint.boardingInstructions ||
                      'No boarding instructions recorded.'}
                  </p>
                </section>
              )}
              <p className="draft-preview-notice">
                All records shown here remain unpublished development drafts.
              </p>
            </aside>
          </section>
        )}
      </main>
    </div>
  );
}
