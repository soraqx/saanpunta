import { useEffect, useMemo, useRef, useState } from 'react';
import AuthoringSavedDraftPreview from './AuthoringSavedDraftPreview.jsx';
import MapCanvas from './components/MapCanvas.jsx';
import {
  BOARDING_POINT_KINDS,
  VERIFICATION_STATUSES,
  createEmptyTransitDataset,
  createEntityId,
  mapTransitSourceFiles,
  parseTransitFiles,
  serializeTransitFiles,
  validateTransitDataset,
} from './transit-data.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function formatCoordinates(point) {
  return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
}

function linesToList(value) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function listToLines(value) {
  return Array.isArray(value) ? value.join('\n') : '';
}

async function readJsonResponse(response) {
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error(
      `The local draft service returned an invalid response (HTTP ${response.status}).`,
    );
  }
  if (!response.ok) {
    throw new Error(
      result?.error || `The local draft service failed (HTTP ${response.status}).`,
    );
  }
  return result;
}

function routePattern(dataset, patternId) {
  return dataset.patterns.find((pattern) => pattern.id === patternId);
}

function featureForPattern(dataset, pattern) {
  return (
    dataset.shapes.features.find((feature) => feature.id === pattern?.shapeId) ??
    null
  );
}

export default function AuthoringApp() {
  const [dataset, setDataset] = useState(createEmptyTransitDataset);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [selectedPatternId, setSelectedPatternId] = useState('');
  const [selectedPointId, setSelectedPointId] = useState('');
  const [selectedVertexIndex, setSelectedVertexIndex] = useState(null);
  const [interactionMode, setInteractionMode] = useState('navigate');
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const [exportMessage, setExportMessage] = useState('');
  const [workspaceView, setWorkspaceView] = useState('editing');
  const [saveState, setSaveState] = useState('idle');
  const [saveError, setSaveError] = useState('');
  const [pendingDraftReview, setPendingDraftReview] = useState(null);
  const [confirmSharedEffects, setConfirmSharedEffects] = useState(false);
  const [lastSavedDraft, setLastSavedDraft] = useState(null);
  const [editRevision, setEditRevision] = useState(0);
  const [storedDraftPreview, setStoredDraftPreview] = useState(null);
  const [previewState, setPreviewState] = useState('idle');
  const [previewError, setPreviewError] = useState('');
  const editRevisionRef = useRef(0);
  const selectionRef = useRef({ routeId: '', patternId: '' });

  const currentRoute = dataset.routes.find(
    (route) => route.id === selectedRouteId,
  );
  const currentPattern = routePattern(dataset, selectedPatternId);
  selectionRef.current = {
    routeId: selectedRouteId,
    patternId: selectedPatternId,
  };
  const currentFeature = featureForPattern(dataset, currentPattern);
  const patternIdsForRoute = currentRoute?.patternIds ?? [];
  const patternsForRoute = dataset.patterns.filter((pattern) =>
    patternIdsForRoute.includes(pattern.id),
  );
  const currentReferences = currentPattern?.boardingPoints ?? [];
  const pointsById = useMemo(
    () => new Map(dataset.boardingPoints.map((point) => [point.id, point])),
    [dataset.boardingPoints],
  );
  const currentPoint = pointsById.get(selectedPointId);
  const orderedPointIds = new Set(
    currentReferences.map((reference) => reference.pointId),
  );
  const boardingPointsForMap = dataset.boardingPoints.map((point) => ({
    ...point,
    coordinates: point.coordinates,
    order:
      currentReferences.find((reference) => reference.pointId === point.id)
        ?.order ?? null,
  }));
  const validation = useMemo(
    () => validateTransitDataset(dataset),
    [dataset],
  );
  const shapeCoordinates = currentFeature?.geometry?.coordinates ?? [];
  const hasSessionData =
    dataset.routes.length > 0 ||
    dataset.patterns.length > 0 ||
    dataset.boardingPoints.length > 0 ||
    dataset.shapes.features.length > 0;

  useEffect(() => {
    function warnBeforeLeaving(event) {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [dirty]);

  function recordDatasetChange() {
    const nextRevision = editRevisionRef.current + 1;
    editRevisionRef.current = nextRevision;
    setEditRevision(nextRevision);
  }

  function clearPendingDraftReview() {
    setPendingDraftReview(null);
    setConfirmSharedEffects(false);
    setSaveError('');
    setSaveState((current) =>
      current === 'preparing' || current === 'ready' ? 'idle' : current,
    );
  }

  function markEdited(nextDataset) {
    setDataset(nextDataset);
    setDirty(true);
    recordDatasetChange();
    clearPendingDraftReview();
    setExportMessage('');
  }

  function rememberGeometry() {
    setUndoSnapshot({
      shapeCoordinates: Object.fromEntries(
        dataset.shapes.features.map((feature) => [
          feature.id,
          clone(feature.geometry.coordinates),
        ]),
      ),
      pointCoordinates: Object.fromEntries(
        dataset.boardingPoints.map((point) => [
          point.id,
          clone(point.coordinates),
        ]),
      ),
      pointIds: dataset.boardingPoints.map((point) => point.id),
    });
  }

  function updateRoute(field, value) {
    markEdited({
      ...dataset,
      routes: dataset.routes.map((route) =>
        route.id === selectedRouteId ? { ...route, [field]: value } : route,
      ),
    });
  }

  function updatePattern(field, value) {
    markEdited({
      ...dataset,
      patterns: dataset.patterns.map((pattern) =>
        pattern.id === selectedPatternId
          ? { ...pattern, [field]: value }
          : pattern,
      ),
    });
  }

  function updatePoint(field, value) {
    markEdited({
      ...dataset,
      boardingPoints: dataset.boardingPoints.map((point) =>
        point.id === selectedPointId ? { ...point, [field]: value } : point,
      ),
    });
  }

  function createRoute() {
    const route = {
      id: createEntityId('route'),
      name: '',
      mode: '',
      vehicleClass: '',
      patternIds: [],
      verificationStatus: 'unknown',
      sourceRefs: [],
    };
    markEdited({ ...dataset, routes: [...dataset.routes, route] });
    setSelectedRouteId(route.id);
    setSelectedPatternId('');
    setSelectedPointId('');
    setSelectedVertexIndex(null);
    setUndoSnapshot(null);
    setInteractionMode('navigate');
  }

  function createPattern() {
    if (!currentRoute) return;
    const pattern = {
      id: createEntityId('pattern'),
      routeId: currentRoute.id,
      headsign: '',
      shapeId: createEntityId('shape'),
      boardingPoints: [],
      observedAt: '',
      notes: '',
      sourceRefs: [],
    };
    const shape = {
      type: 'Feature',
      id: pattern.shapeId,
      properties: {},
      geometry: { type: 'LineString', coordinates: [] },
    };
    markEdited({
      ...dataset,
      routes: dataset.routes.map((route) =>
        route.id === currentRoute.id
          ? { ...route, patternIds: [...route.patternIds, pattern.id] }
          : route,
      ),
      patterns: [...dataset.patterns, pattern],
      shapes: {
        ...dataset.shapes,
        features: [...dataset.shapes.features, shape],
      },
    });
    setSelectedPatternId(pattern.id);
    setSelectedVertexIndex(null);
    setUndoSnapshot(null);
    setInteractionMode('navigate');
  }

  function chooseRoute(routeId) {
    const route = dataset.routes.find((item) => item.id === routeId);
    setSelectedRouteId(routeId);
    setSelectedPatternId(route?.patternIds[0] ?? '');
    clearPendingDraftReview();
    setSelectedPointId('');
    setSelectedVertexIndex(null);
    setUndoSnapshot(null);
    setInteractionMode('navigate');
  }

  function appendVertex(point) {
    if (!currentPattern || !currentFeature) return;
    rememberGeometry();
    const nextCoordinates = [
      ...currentFeature.geometry.coordinates,
      [point.lng, point.lat],
    ];
    markEdited({
      ...dataset,
      shapes: {
        ...dataset.shapes,
        features: dataset.shapes.features.map((feature) =>
          feature.id === currentPattern.shapeId
            ? {
                ...feature,
                geometry: {
                  ...feature.geometry,
                  coordinates: nextCoordinates,
                },
              }
            : feature,
        ),
      },
    });
  }

  function moveVertex(index, point) {
    if (!currentFeature) return;
    rememberGeometry();
    const nextCoordinates = currentFeature.geometry.coordinates.map(
      (coordinate, coordinateIndex) =>
        coordinateIndex === index ? [point.lng, point.lat] : coordinate,
    );
    markEdited({
      ...dataset,
      shapes: {
        ...dataset.shapes,
        features: dataset.shapes.features.map((feature) =>
          feature.id === currentPattern.shapeId
            ? {
                ...feature,
                geometry: { ...feature.geometry, coordinates: nextCoordinates },
              }
            : feature,
        ),
      },
    });
    setSelectedVertexIndex(null);
    setInteractionMode('navigate');
  }

  function deleteVertex(index) {
    if (!currentFeature) return;
    rememberGeometry();
    const nextCoordinates = currentFeature.geometry.coordinates.filter(
      (_, coordinateIndex) => coordinateIndex !== index,
    );
    markEdited({
      ...dataset,
      shapes: {
        ...dataset.shapes,
        features: dataset.shapes.features.map((feature) =>
          feature.id === currentPattern.shapeId
            ? {
                ...feature,
                geometry: { ...feature.geometry, coordinates: nextCoordinates },
              }
            : feature,
        ),
      },
    });
    setSelectedVertexIndex(null);
    if (interactionMode === 'move-vertex') setInteractionMode('navigate');
  }

  function addBoardingPoint(point) {
    if (!currentPattern) return;
    const boardingPoint = {
      id: createEntityId('point'),
      name: '',
      kind: '',
      coordinates: point,
      boardingInstructions: '',
      observedAt: '',
      sourceRefs: [],
    };
    rememberGeometry();
    markEdited({
      ...dataset,
      boardingPoints: [...dataset.boardingPoints, boardingPoint],
    });
    setSelectedPointId(boardingPoint.id);
  }

  function moveBoardingPoint(pointId, coordinates) {
    rememberGeometry();
    markEdited({
      ...dataset,
      boardingPoints: dataset.boardingPoints.map((point) =>
        point.id === pointId ? { ...point, coordinates } : point,
      ),
    });
    setSelectedVertexIndex(null);
    setInteractionMode('navigate');
  }

  function undoGeometry() {
    if (!undoSnapshot) return;
    markEdited({
      ...dataset,
      shapes: {
        ...dataset.shapes,
        features: dataset.shapes.features.map((feature) =>
          undoSnapshot.shapeCoordinates[feature.id]
            ? {
                ...feature,
                geometry: {
                  ...feature.geometry,
                  coordinates: undoSnapshot.shapeCoordinates[feature.id],
                },
              }
            : feature,
        ),
      },
      boardingPoints: dataset.boardingPoints
        .filter((point) => undoSnapshot.pointIds.includes(point.id))
        .map((point) => ({
          ...point,
          coordinates:
            undoSnapshot.pointCoordinates[point.id] ?? point.coordinates,
        })),
    });
    setUndoSnapshot(null);
  }

  function addPointToPattern() {
    if (
      !currentPattern ||
      !currentPoint ||
      !BOARDING_POINT_KINDS.includes(currentPoint.kind) ||
      currentPoint.kind === 'landmark'
    ) {
      return;
    }
    if (orderedPointIds.has(currentPoint.id)) return;
    const references = [
      ...currentReferences,
      { pointId: currentPoint.id, order: currentReferences.length + 1 },
    ];
    markEdited({
      ...dataset,
      patterns: dataset.patterns.map((pattern) =>
        pattern.id === currentPattern.id
          ? { ...pattern, boardingPoints: references }
          : pattern,
      ),
    });
  }

  function updatePointOrder(index, offset) {
    const nextIndex = index + offset;
    if (
      !currentPattern ||
      nextIndex < 0 ||
      nextIndex >= currentReferences.length
    ) {
      return;
    }
    const reordered = [...currentReferences];
    [reordered[index], reordered[nextIndex]] = [
      reordered[nextIndex],
      reordered[index],
    ];
    markEdited({
      ...dataset,
      patterns: dataset.patterns.map((pattern) =>
        pattern.id === currentPattern.id
          ? {
              ...pattern,
              boardingPoints: reordered.map((reference, referenceIndex) => ({
                ...reference,
                order: referenceIndex + 1,
              })),
            }
          : pattern,
      ),
    });
  }

  function removePointFromPattern(pointId) {
    markEdited({
      ...dataset,
      patterns: dataset.patterns.map((pattern) =>
        pattern.id === currentPattern?.id
          ? {
              ...pattern,
              boardingPoints: pattern.boardingPoints
                .filter((reference) => reference.pointId !== pointId)
                .map((reference, index) => ({ ...reference, order: index + 1 })),
            }
          : pattern,
      ),
    });
  }

  function deleteBoardingPoint() {
    if (!currentPoint) return;
    const confirmed = window.confirm(
      `Delete "${currentPoint.name || currentPoint.id}" from this dataset and every pattern that uses it?`,
    );
    if (!confirmed) return;
    markEdited({
      ...dataset,
      boardingPoints: dataset.boardingPoints.filter(
        (point) => point.id !== currentPoint.id,
      ),
      patterns: dataset.patterns.map((pattern) => {
        const remaining = pattern.boardingPoints.filter(
          (reference) => reference.pointId !== currentPoint.id,
        );
        return {
          ...pattern,
          boardingPoints: remaining.map((reference, index) => ({
            ...reference,
            order: index + 1,
          })),
        };
      }),
    });
    setSelectedPointId('');
  }

  async function importDataset(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    setImportMessage('');
    setImportError('');
    setExportMessage('');
    try {
      const selectedFiles = mapTransitSourceFiles(files);
      const fileContents = Object.fromEntries(
        await Promise.all(
          Object.entries(selectedFiles).map(async ([filename, file]) => [
            filename,
            await file.text(),
          ]),
        ),
      );
      const imported = parseTransitFiles(fileContents);
      if (
        (dirty || hasSessionData) &&
        !window.confirm(
          'Replace the current editing session? Any unsaved work will be discarded.',
        )
      ) {
        setImportMessage('Import cancelled; the current editing session is unchanged.');
        return;
      }
      setDataset(imported.dataset);
      setDirty(false);
      recordDatasetChange();
      clearPendingDraftReview();
      const firstRoute = imported.dataset.routes[0];
      setSelectedRouteId(firstRoute?.id ?? '');
      setSelectedPatternId(firstRoute?.patternIds[0] ?? '');
      setSelectedPointId('');
      setSelectedVertexIndex(null);
      setUndoSnapshot(null);
      setInteractionMode('navigate');
      setImportMessage(
        `Opened and validated four source files. ${imported.warnings.length} review warning(s).`,
      );
    } catch (error) {
      setImportError(error.message);
    }
  }

  function exportDataset() {
    setExportMessage('');
    try {
      const files = serializeTransitFiles(dataset);
      for (const [filename, contents] of Object.entries(files)) {
        const blob = new Blob([`${contents}\n`], {
          type: filename.endsWith('.geojson')
            ? 'application/geo+json'
            : 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportMessage(
        'Downloaded the four source files as a backup. This does not save a draft to Convex.',
      );
    } catch (error) {
      setExportMessage(error.message);
    }
  }

  async function prepareDevelopmentDraft() {
    if (!currentRoute || !currentPattern) {
      setSaveError('Select a route and its direction before saving a draft.');
      return;
    }
    if (validation.errors.length > 0) {
      setSaveError('Fix the blocking data errors before preparing a draft.');
      return;
    }

    const routeId = selectedRouteId;
    const patternId = selectedPatternId;
    const revision = editRevisionRef.current;
    setSaveState('preparing');
    setSaveError('');
    setPendingDraftReview(null);
    setConfirmSharedEffects(false);

    try {
      const response = await fetch('/__local/transit/draft-import/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          routeId,
          patternId,
          files: serializeTransitFiles(dataset),
        }),
      });
      const review = await readJsonResponse(response);

      if (
        editRevisionRef.current !== revision ||
        selectionRef.current.routeId !== routeId ||
        selectionRef.current.patternId !== patternId
      ) {
        setSaveState('idle');
        setSaveError(
          'The editor changed while the draft was being prepared. Review the current selection and prepare it again.',
        );
        return;
      }
      if (
        typeof review.token !== 'string' ||
        !Array.isArray(review.warnings) ||
        !Array.isArray(review.affectedPatterns)
      ) {
        throw new Error('The local draft service returned an invalid review.');
      }

      setPendingDraftReview({
        ...review,
        routeId,
        patternId,
        revision,
      });
      setSaveState('ready');
    } catch (error) {
      setSaveState('idle');
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Could not prepare the development draft.',
      );
    }
  }

  async function confirmDevelopmentDraftSave() {
    if (!pendingDraftReview) return;
    if (
      pendingDraftReview.affectedPatterns.length > 0 &&
      !confirmSharedEffects
    ) {
      setSaveError('Confirm the listed shared-pattern effects before saving.');
      return;
    }

    setSaveState('saving');
    setSaveError('');
    try {
      const response = await fetch('/__local/transit/draft-import/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: pendingDraftReview.token,
          confirmSharedEffects,
        }),
      });
      const result = await readJsonResponse(response);
      if (
        result.publicationStatus !== 'draft' ||
        result.patternExternalId !== pendingDraftReview.patternId ||
        typeof result.savedAt !== 'string'
      ) {
        throw new Error('The local draft service returned an invalid save result.');
      }

      setLastSavedDraft({
        routeId: pendingDraftReview.routeId,
        patternId: result.patternExternalId,
        revision: pendingDraftReview.revision,
        savedAt: result.savedAt,
      });
      setPendingDraftReview(null);
      setConfirmSharedEffects(false);
      setSaveState('idle');
      setSaveError('');
      setPreviewState('idle');
      setPreviewError('');
    } catch (error) {
      setPendingDraftReview(null);
      setConfirmSharedEffects(false);
      setSaveState('idle');
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Could not save the development draft. Prepare and review it again before retrying.',
      );
    }
  }

  async function previewSavedDraft() {
    if (!lastSavedDraft) return;
    setPreviewState('loading');
    setPreviewError('');
    const query = new URLSearchParams({
      patternExternalId: lastSavedDraft.patternId,
    });
    try {
      const response = await fetch(
        `/__local/transit/draft-preview?${query.toString()}`,
      );
      const draft = await readJsonResponse(response);
      if (
        draft.pattern?.externalId !== lastSavedDraft.patternId ||
        draft.pattern.publicationStatus !== 'draft'
      ) {
        throw new Error(
          'The stored pattern is no longer an unpublished development draft.',
        );
      }
      setStoredDraftPreview(draft);
      setPreviewState('ready');
      setWorkspaceView('preview');
    } catch (error) {
      setPreviewState('error');
      setPreviewError(
        error instanceof Error
          ? error.message
          : 'Could not load the saved development draft.',
      );
    }
  }

  function handleMapAction(point) {
    if (interactionMode === 'draw') appendVertex(point);
    if (interactionMode === 'point') addBoardingPoint(point);
    if (interactionMode === 'move-vertex' && selectedVertexIndex !== null) {
      moveVertex(selectedVertexIndex, point);
    }
    if (interactionMode === 'move-point' && currentPoint) {
      moveBoardingPoint(currentPoint.id, point);
    }
    if (interactionMode === 'move-vertex' && selectedVertexIndex !== null) {
      moveVertex(selectedVertexIndex, point);
    }
    if (interactionMode === 'move-point' && currentPoint) {
      moveBoardingPoint(currentPoint.id, point);
    }
  }

  const existingPoints = dataset.boardingPoints.filter(
    (point) => !orderedPointIds.has(point.id) && point.kind !== 'landmark',
  );
  const importInputId = 'import-transit-files';
  const selectedDirectionIsSaved = Boolean(
    lastSavedDraft &&
      lastSavedDraft.routeId === selectedRouteId &&
      lastSavedDraft.patternId === selectedPatternId &&
      lastSavedDraft.revision === editRevision,
  );

  return (
    <div className="authoring-shell">
      <header className="topbar">
        <p className="site-context">Bulacan transit data · local authoring</p>
        <p className="preview-label">Not part of the production app</p>
      </header>

      <main>
        <section className="page-intro authoring-intro">
          <h1>Map one direction at a time</h1>
          <p>
            Draw the observed vehicle path and record boarding places and
            evidence. Save a selected direction to Convex development only
            after reviewing its conversion warnings and shared-record effects.
          </p>
        </section>

        <div className="authoring-actions">
          {workspaceView === 'editing' && (
            <>
              <button
                className="button button-secondary"
                type="button"
                onClick={createRoute}
              >
                Create route
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => document.getElementById(importInputId)?.click()}
              >
                Open route files
              </button>
              <input
                id={importInputId}
                type="file"
                accept=".json,.geojson,application/json,application/geo+json"
                multiple
                hidden
                tabIndex={-1}
                aria-hidden="true"
                onChange={importDataset}
              />
              <button
                className="button button-secondary"
                type="button"
                onClick={exportDataset}
                disabled={validation.errors.length > 0}
              >
                Download backup
              </button>
              <button
                className="button button-primary"
                type="button"
                onClick={prepareDevelopmentDraft}
                disabled={
                  !currentRoute ||
                  !currentPattern ||
                  validation.errors.length > 0 ||
                  saveState === 'preparing' ||
                  saveState === 'ready' ||
                  saveState === 'saving'
                }
              >
                {saveState === 'preparing'
                  ? 'Preparing draft…'
                  : 'Save development draft'}
              </button>
              {lastSavedDraft && (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={previewSavedDraft}
                  disabled={previewState === 'loading'}
                >
                  {previewState === 'loading'
                    ? 'Loading saved draft…'
                    : 'Preview saved draft'}
                </button>
              )}
            </>
          )}
          <span className="unsaved-indicator" role="status">
            {saveState === 'saving'
              ? 'Saving to Convex development…'
              : !hasSessionData
                ? 'No route data open'
                : selectedDirectionIsSaved
                  ? 'Selected direction saved to Convex'
                  : 'Changes not yet saved to Convex'}
          </span>
        </div>

        {importError && (
          <p className="authoring-feedback is-error" role="alert">
            {importError}
          </p>
        )}
        {importMessage && (
          <p className="authoring-feedback" role="status" aria-live="polite">
            {importMessage}
          </p>
        )}
        {exportMessage && (
          <p className="authoring-feedback" role="status" aria-live="polite">
            {exportMessage}
          </p>
        )}
        {saveError && (
          <p className="authoring-feedback is-error" role="alert">
            {saveError}
          </p>
        )}
        {previewError && (
          <p className="authoring-feedback is-error" role="alert">
            {previewError}
          </p>
        )}
        {lastSavedDraft && (
          <p className="authoring-feedback" role="status" aria-live="polite">
            Saved development draft pattern ID {lastSavedDraft.patternId} at{' '}
            {new Date(lastSavedDraft.savedAt).toLocaleString()}. This did not
            download a backup.
          </p>
        )}
        {saveState === 'preparing' && (
          <p className="authoring-feedback" role="status" aria-live="polite">
            Converting and checking the selected direction in Convex
            development. No data has been written.
          </p>
        )}

        {pendingDraftReview && workspaceView === 'editing' && (
          <section
            className="draft-review-panel"
            aria-labelledby="draft-review-title"
          >
            <h2 id="draft-review-title">Review before saving</h2>
            <p>
              This package contains one route direction and its ordered
              boarding points. Review every warning and affected pattern; this
              step has not written to Convex.
            </p>
            <dl className="draft-review-summary">
              <div>
                <dt>Route</dt>
                <dd>{pendingDraftReview.report.included.route}</dd>
              </div>
              <div>
                <dt>Direction</dt>
                <dd>{pendingDraftReview.report.included.pattern}</dd>
              </div>
              <div>
                <dt>Shape</dt>
                <dd>{pendingDraftReview.report.included.shape}</dd>
              </div>
              <div>
                <dt>Ordered boarding visits</dt>
                <dd>
                  {pendingDraftReview.report.included.orderedBoardingVisits.join(
                    ' → ',
                  ) || 'None'}
                </dd>
              </div>
            </dl>

            <h3>Conversion warnings</h3>
            {pendingDraftReview.warnings.length > 0 ? (
              <ul className="draft-review-list is-warning">
                {pendingDraftReview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : (
              <p>No conversion warnings.</p>
            )}

            <h3>Other patterns affected by shared records</h3>
            {pendingDraftReview.affectedPatterns.length > 0 ? (
              <ul className="draft-review-list">
                {pendingDraftReview.affectedPatterns.map((pattern) => {
                  const sharedRecords = [
                    pattern.sharedRecords.routeExternalId &&
                      `route ${pattern.sharedRecords.routeExternalId}`,
                    pattern.sharedRecords.shapeExternalId &&
                      `shape ${pattern.sharedRecords.shapeExternalId}`,
                    pattern.sharedRecords.boardingPointExternalIds.length > 0 &&
                      `boarding points ${pattern.sharedRecords.boardingPointExternalIds.join(', ')}`,
                  ].filter(Boolean);
                  return (
                    <li key={pattern.patternExternalId}>
                      <strong>{pattern.patternExternalId}</strong>
                      {pattern.headsign ? ` · ${pattern.headsign}` : ''} —{' '}
                      {pattern.willReturnToDraft
                        ? 'will be returned to draft'
                        : 'remains draft'}
                      <span>
                        Shared records: {sharedRecords.join('; ')}.
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>No other patterns share records with this import.</p>
            )}

            {pendingDraftReview.affectedPatterns.length > 0 && (
              <label className="draft-review-confirmation">
                <input
                  type="checkbox"
                  checked={confirmSharedEffects}
                  onChange={(event) =>
                    setConfirmSharedEffects(event.target.checked)
                  }
                />
                <span>
                  I reviewed these shared-record effects and confirm the
                  affected patterns may return to draft.
                </span>
              </label>
            )}
            <div className="draft-review-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={confirmDevelopmentDraftSave}
                disabled={
                  saveState === 'saving' ||
                  (pendingDraftReview.affectedPatterns.length > 0 &&
                    !confirmSharedEffects)
                }
              >
                {saveState === 'saving'
                  ? 'Saving development draft…'
                  : 'Confirm and save draft'}
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => {
                  setPendingDraftReview(null);
                  setConfirmSharedEffects(false);
                  setSaveState('idle');
                  setSaveError('');
                }}
                disabled={saveState === 'saving'}
              >
                Cancel review
              </button>
            </div>
          </section>
        )}

        {workspaceView === 'editing' ? (
          <>
        <div className="authoring-layout">
          <section className="authoring-panel" aria-label="Route data editor">
            <section className="editor-section">
              <h2>Route service</h2>
              {dataset.routes.length === 0 ? (
                <p className="editor-empty">
                  Start with a route service. Its name is public-facing; the
                  permanent ID is created once and stays with the record.
                </p>
              ) : (
                <>
                  <label htmlFor="route-select">Editing route</label>
                  <select
                    className="editor-control"
                    id="route-select"
                    value={selectedRouteId}
                    onChange={(event) => chooseRoute(event.target.value)}
                  >
                    {dataset.routes.map((route) => (
                      <option key={route.id} value={route.id}>
                        {route.name || 'Unnamed route'} — {route.id}
                      </option>
                    ))}
                  </select>
                  {currentRoute && (
                    <>
                      <p className="entity-id">Permanent ID: {currentRoute.id}</p>
                      <label htmlFor="route-name">Public-facing route name</label>
                      <input
                        className="editor-control"
                        id="route-name"
                        value={currentRoute.name}
                        onChange={(event) => updateRoute('name', event.target.value)}
                      />
                      <label htmlFor="route-mode">Mode</label>
                      <input
                        className="editor-control"
                        id="route-mode"
                        list="transit-mode-options"
                        placeholder="jeepney, bus, or another mode"
                        value={currentRoute.mode}
                        onChange={(event) => updateRoute('mode', event.target.value)}
                      />
                      <datalist id="transit-mode-options">
                        <option value="jeepney" />
                        <option value="bus" />
                        <option value="other" />
                        <option value="unknown" />
                      </datalist>
                      <label htmlFor="vehicle-class">Vehicle class</label>
                      <input
                        className="editor-control"
                        id="vehicle-class"
                        placeholder="For example: jeepney; use Unknown if not known"
                        value={currentRoute.vehicleClass}
                        onChange={(event) =>
                          updateRoute('vehicleClass', event.target.value)
                        }
                      />
                      <label htmlFor="verification-status">Verification status</label>
                      <select
                        className="editor-control"
                        id="verification-status"
                        value={currentRoute.verificationStatus}
                        onChange={(event) =>
                          updateRoute('verificationStatus', event.target.value)
                        }
                      >
                        {VERIFICATION_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                      <label htmlFor="verified-at">Verified on (optional)</label>
                      <input
                        className="editor-control"
                        id="verified-at"
                        type="date"
                        value={currentRoute.verifiedAt ?? ''}
                        onChange={(event) =>
                          updateRoute('verifiedAt', event.target.value)
                        }
                      />
                      <label htmlFor="route-sources">Source references (one per line)</label>
                      <textarea
                        className="editor-control"
                        id="route-sources"
                        rows="3"
                        value={listToLines(currentRoute.sourceRefs)}
                        onChange={(event) =>
                          updateRoute('sourceRefs', linesToList(event.target.value))
                        }
                      />
                    </>
                  )}
                </>
              )}
            </section>

            {currentRoute && (
              <section className="editor-section">
                <div className="section-title-row">
                  <h2>Directional pattern</h2>
                  <button
                    className="text-button"
                    type="button"
                    onClick={createPattern}
                  >
                    Add direction
                  </button>
                </div>
                {patternsForRoute.length === 0 ? (
                  <p className="editor-empty">
                    Add a direction. Its path must be drawn independently; a
                    return direction is never reversed from another pattern.
                  </p>
                ) : (
                  <>
                    <label htmlFor="pattern-select">Editing direction</label>
                    <select
                      className="editor-control"
                      id="pattern-select"
                      value={selectedPatternId}
                      onChange={(event) => {
                        setSelectedPatternId(event.target.value);
                        clearPendingDraftReview();
                        setSelectedVertexIndex(null);
                        setUndoSnapshot(null);
                        setInteractionMode('navigate');
                      }}
                    >
                      {patternsForRoute.map((pattern) => (
                        <option key={pattern.id} value={pattern.id}>
                          {pattern.headsign || 'Unlabeled destination sign'} — {pattern.id}
                        </option>
                      ))}
                    </select>
                    {currentPattern && (
                      <>
                        <p className="entity-id">
                          Pattern ID: {currentPattern.id} · Shape ID: {currentPattern.shapeId}
                        </p>
                        <label htmlFor="pattern-headsign">Destination sign / headsign</label>
                        <input
                          className="editor-control"
                          id="pattern-headsign"
                          value={currentPattern.headsign}
                          onChange={(event) =>
                            updatePattern('headsign', event.target.value)
                          }
                        />
                        <label htmlFor="pattern-observed-at">Observed on (optional)</label>
                        <input
                          className="editor-control"
                          id="pattern-observed-at"
                          type="date"
                          value={currentPattern.observedAt}
                          onChange={(event) =>
                            updatePattern('observedAt', event.target.value)
                          }
                        />
                        <label htmlFor="pattern-notes">Direction notes (optional)</label>
                        <textarea
                          className="editor-control"
                          id="pattern-notes"
                          rows="3"
                          value={currentPattern.notes}
                          onChange={(event) =>
                            updatePattern('notes', event.target.value)
                          }
                        />
                        <label htmlFor="pattern-sources">
                          Source references (one per line)
                        </label>
                        <textarea
                          className="editor-control"
                          id="pattern-sources"
                          rows="3"
                          value={listToLines(currentPattern.sourceRefs)}
                          onChange={(event) =>
                            updatePattern('sourceRefs', linesToList(event.target.value))
                          }
                        />
                      </>
                    )}
                  </>
                )}
              </section>
            )}

            {currentPattern && (
              <section className="editor-section">
                <h2>Boarding points in order</h2>
                <p className="editor-help">
                  A landmark is not a boarding point. Add only places where
                  boarding was observed or designated.
                </p>
                {currentReferences.length > 0 ? (
                  <ol className="editor-point-order">
                    {currentReferences.map((reference, index) => {
                      const point = pointsById.get(reference.pointId);
                      return (
                        <li key={reference.pointId}>
                          <div>
                            <strong>{point?.name || 'Unnamed point'}</strong>
                            <span className="entity-id">
                              {reference.order}. {point?.kind?.replace(/_/g, ' ')} ·{' '}
                              {reference.pointId}
                            </span>
                          </div>
                          <div className="point-order-actions">
                            <button
                              className="text-button"
                              type="button"
                              aria-label={`Move ${point?.name || 'boarding point'} earlier`}
                              disabled={index === 0}
                              onClick={() => updatePointOrder(index, -1)}
                            >
                              Up
                            </button>
                            <button
                              className="text-button"
                              type="button"
                              aria-label={`Move ${point?.name || 'boarding point'} later`}
                              disabled={index === currentReferences.length - 1}
                              onClick={() => updatePointOrder(index, 1)}
                            >
                              Down
                            </button>
                            <button
                              className="text-button"
                              type="button"
                              onClick={() => removePointFromPattern(reference.pointId)}
                            >
                              Remove
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="editor-empty">
                    No boarding points are assigned to this direction yet.
                  </p>
                )}

                <label htmlFor="existing-point-select">Reuse an existing boarding point</label>
                <div className="inline-form">
                  <select
                    className="editor-control"
                    id="existing-point-select"
                    value={selectedPointId}
                    onChange={(event) => setSelectedPointId(event.target.value)}
                  >
                    <option value="">Choose a point</option>
                    {existingPoints.map((point) => (
                      <option key={point.id} value={point.id}>
                        {point.name || 'Unnamed point'} ({point.kind})
                      </option>
                    ))}
                  </select>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={
                      !currentPoint ||
                      !BOARDING_POINT_KINDS.includes(currentPoint.kind) ||
                      currentPoint.kind === 'landmark' ||
                      orderedPointIds.has(currentPoint.id)
                    }
                    onClick={addPointToPattern}
                  >
                    Add in order
                  </button>
                </div>
              </section>
            )}

            {currentPoint && (
              <section className="editor-section">
                <div className="section-title-row">
                  <h2>Boarding-point record</h2>
                  <button
                    className="text-button destructive-action"
                    type="button"
                    onClick={deleteBoardingPoint}
                  >
                    Delete point
                  </button>
                </div>
                <p className="entity-id">Permanent ID: {currentPoint.id}</p>
                <p className="coordinate-readout">
                  {formatCoordinates(currentPoint.coordinates)}
                </p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => {
                    setSelectedVertexIndex(null);
                    setInteractionMode('move-point');
                  }}
                >
                  Move selected point on map
                </button>
                <label htmlFor="point-name">Place name</label>
                <input
                  className="editor-control"
                  id="point-name"
                  value={currentPoint.name}
                  onChange={(event) => updatePoint('name', event.target.value)}
                />
                <label htmlFor="point-kind">Kind</label>
                <select
                  className="editor-control"
                  id="point-kind"
                  value={currentPoint.kind}
                  onChange={(event) => updatePoint('kind', event.target.value)}
                >
                  <option value="">Choose a kind</option>
                  {BOARDING_POINT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                {currentPoint.kind === 'landmark' && (
                  <p className="editor-help">
                    This landmark is a map reference only and cannot be added to
                    the boarding order.
                  </p>
                )}
                <label htmlFor="point-instructions">Boarding instructions (optional)</label>
                <textarea
                  className="editor-control"
                  id="point-instructions"
                  rows="3"
                  value={currentPoint.boardingInstructions ?? ''}
                  onChange={(event) =>
                    updatePoint('boardingInstructions', event.target.value)
                  }
                />
                <label htmlFor="point-observed-at">Observed on (optional)</label>
                <input
                  className="editor-control"
                  id="point-observed-at"
                  type="date"
                  value={currentPoint.observedAt ?? ''}
                  onChange={(event) => updatePoint('observedAt', event.target.value)}
                />
                <label htmlFor="point-sources">Source references (one per line)</label>
                <textarea
                  className="editor-control"
                  id="point-sources"
                  rows="3"
                  value={listToLines(currentPoint.sourceRefs)}
                  onChange={(event) =>
                    updatePoint('sourceRefs', linesToList(event.target.value))
                  }
                />
              </section>
            )}
          </section>

          <section className="authoring-map-panel" aria-labelledby="authoring-map-title">
            <div className="map-heading">
              <div>
                <h2 id="authoring-map-title">Route and boarding-point map</h2>
                <p className="section-lead">
                  Click sequentially to trace the observed path. Coordinates
                  are recorded exactly as drawn.
                </p>
              </div>
              <span className="map-state-label">Local editor</span>
            </div>

            <div className="map-mode-controls" role="group" aria-label="Map interaction mode">
              <button
                className="button button-secondary"
                type="button"
                aria-pressed={interactionMode === 'navigate'}
                onClick={() => setInteractionMode('navigate')}
              >
                Navigate
              </button>
              <button
                className="button button-secondary"
                type="button"
                aria-pressed={interactionMode === 'draw'}
                disabled={!currentPattern}
                onClick={() => setInteractionMode('draw')}
              >
                Draw route
              </button>
              <button
                className="button button-secondary"
                type="button"
                aria-pressed={interactionMode === 'point'}
                disabled={!currentPattern}
                onClick={() => {
                  setSelectedVertexIndex(null);
                  setInteractionMode('point');
                }}
              >
                Place point
              </button>
              <button
                className="button button-secondary"
                type="button"
                aria-pressed={interactionMode === 'move-vertex'}
                disabled={selectedVertexIndex === null}
                onClick={() => setInteractionMode('move-vertex')}
              >
                Move selected vertex
              </button>
              <button
                className="button button-secondary"
                type="button"
                aria-pressed={interactionMode === 'move-point'}
                disabled={!currentPoint}
                onClick={() => {
                  setSelectedVertexIndex(null);
                  setInteractionMode('move-point');
                }}
              >
                Move selected point
              </button>
            </div>
            <p className="mode-instructions" role="status" aria-live="polite">
              {interactionMode === 'draw'
                ? 'Draw mode: click map positions in travel order. Select a listed vertex to move it from the map.'
                : interactionMode === 'point'
                  ? 'Place-point mode: click to add an unclassified marker. It is not added to the boarding order until you choose its kind and add it explicitly.'
                  : interactionMode === 'move-vertex'
                    ? `Move-vertex mode: click a new map position for vertex ${(selectedVertexIndex ?? 0) + 1}. This mode ends after one move.`
                    : interactionMode === 'move-point'
                      ? 'Move-point mode: click the new location for the selected point. This mode ends after one move.'
                      : 'Navigate mode: pan and zoom the map. Map clicks do not edit the route.'}
            </p>

            <MapCanvas
              interactionMode={interactionMode}
              onMapAction={handleMapAction}
              routeGeometry={currentFeature}
              boardingPoints={boardingPointsForMap}
              selectedPointId={selectedPointId}
              onBoardingPointSelect={setSelectedPointId}
              showVertices={
                interactionMode === 'draw' || interactionMode === 'move-vertex'
              }
            />
            <p className="map-instructions" id="map-instructions">
              Use Navigate mode for normal map movement. Draw route adds ordered
              vertices, Place point adds an unclassified point, and the two
              Move modes reposition only the selected item.
            </p>
            <ul className="map-legend" aria-label="Authoring map markers">
              <li>
                <span className="legend-mark legend-route" aria-hidden="true" />
                Directional route shape
              </li>
              <li>
                <span className="legend-mark legend-boarding" aria-hidden="true" />
                Ordered point marker
              </li>
              <li>
                <span className="legend-mark legend-vertex" aria-hidden="true" />
                Editable route vertex
              </li>
            </ul>

            <div className="geometry-tools">
              <h3>Route vertices</h3>
              <button
                className="button button-secondary"
                type="button"
                disabled={!undoSnapshot}
                onClick={undoGeometry}
              >
                Undo last geometry edit
              </button>
              {shapeCoordinates.length === 0 ? (
                <p className="editor-empty">
                  No route vertices yet. Choose Draw route, then click at least
                  two positions.
                </p>
              ) : (
                <ol className="vertex-list">
                  {shapeCoordinates.map(([lng, lat], index) => (
                    <li key={`${currentPattern?.shapeId}-${index}`}>
                      <span>
                        {index + 1}. {lat.toFixed(5)}, {lng.toFixed(5)}
                      </span>
                      <button
                        className="text-button destructive-action"
                        type="button"
                        aria-label={`Delete route vertex ${index + 1}`}
                        onClick={() => deleteVertex(index)}
                      >
                        Delete vertex
                      </button>
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => {
                          setSelectedVertexIndex(index);
                          setInteractionMode('move-vertex');
                        }}
                      >
                        Move on map
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </div>

        <section className="validation-panel" aria-labelledby="validation-title">
          <div className="section-title-row">
            <div>
              <h2 id="validation-title">Data checks</h2>
              <p className="section-lead">
                Errors block backup download and draft saving. Warnings need
                maintainer review but do not rewrite or snap your data.
              </p>
            </div>
            <span className={validation.errors.length ? 'validation-count has-errors' : 'validation-count'}>
              {validation.errors.length
                ? `${validation.errors.length} error(s)`
                : 'No blocking errors'}
            </span>
          </div>
          {validation.errors.length > 0 && (
            <ul className="validation-list is-error">
              {validation.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
          {validation.warnings.length > 0 && (
            <ul className="validation-list is-warning">
              {validation.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          {validation.errors.length === 0 && validation.warnings.length === 0 && (
            <p className="editor-empty">
              No records yet. Start a route to see required fields and evidence
              reminders.
            </p>
          )}
          <p className="export-note">
            Download backup creates four portable source files in your browser.
            It is separate from saving the selected direction to Convex
            development.
          </p>
        </section>
          </>
        ) : storedDraftPreview ? (
          <AuthoringSavedDraftPreview
            draft={storedDraftPreview}
            savedAt={lastSavedDraft.savedAt}
            onBack={() => setWorkspaceView('editing')}
          />
        ) : null}
      </main>
    </div>
  );
}
