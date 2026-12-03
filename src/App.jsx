import { useRef, useState } from 'react';
import MapCanvas from './components/MapCanvas.jsx';
import PlaceField from './components/PlaceField.jsx';
import { DEVELOPMENT_PLACES } from './data/development-places.js';
import {
  BULACAN_OVERVIEW_CENTER,
  formatMapPin,
  getLocationFailure,
} from './location.js';

function formatCoordinates(point) {
  return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
}

export default function App({
  transitData = { status: 'unavailable', catalog: null, error: '' },
  selectedRouteId = '',
  selectedPatternId = '',
  onRouteSelect = () => {},
  onPatternSelect = () => {},
  fitRouteKey = null,
  shapeState = { status: 'idle', feature: null, error: '' },
  onRetry = null,
}) {
  const mapSectionRef = useRef(null);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [journeyMessage, setJourneyMessage] = useState('');
  const [locationState, setLocationState] = useState({
    status: 'idle',
    message: '',
  });
  const [locationForOrigin, setLocationForOrigin] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [pins, setPins] = useState({ origin: null, destination: null });
  const [pinTarget, setPinTarget] = useState('origin');
  const [pinNotice, setPinNotice] = useState('');
  const [mapCenter, setMapCenter] = useState(BULACAN_OVERVIEW_CENTER);
  const [mapStatus, setMapStatus] = useState('loading');
  const [mapRetryKey, setMapRetryKey] = useState(0);

  const isLocating = locationState.status === 'loading';
  const transitCatalog = transitData.catalog;
  const selectedPattern = transitCatalog?.patterns.find(
    (pattern) => pattern.id === selectedPatternId,
  );
  const selectedRoute = transitCatalog?.routes.find(
    (route) => route.id === selectedRouteId,
  );
  const selectedBoardingPoints = transitCatalog?.boardingPoints ?? [];

  function changePlace(field, value) {
    if (field === 'origin') {
      setOrigin(value);
      setPins((previous) => ({ ...previous, origin: null }));
    } else {
      setDestination(value);
      setPins((previous) => ({ ...previous, destination: null }));
    }
    setFormErrors((previous) => ({ ...previous, [field]: '' }));
    setJourneyMessage('');
  }

  function requestLocation(useAsOrigin) {
    if (isLocating) return;

    setLocationForOrigin(useAsOrigin);
    if (!window.isSecureContext) {
      setLocationState({
        status: 'unavailable',
        message:
          'Location needs a secure connection. You can still search manually or set a map pin.',
      });
      return;
    }
    if (!navigator.geolocation) {
      setLocationState({
        status: 'unavailable',
        message:
          'This browser cannot provide your location. You can still search manually or set a map pin.',
      });
      return;
    }

    setLocationState({
      status: 'loading',
      message: 'Getting your location…',
    });

    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const point = { lat: coords.latitude, lng: coords.longitude };
          setCurrentLocation(point);
          if (useAsOrigin) {
            setOrigin('Current location');
            setPins((previous) => ({ ...previous, origin: null }));
            setFormErrors((previous) => ({ ...previous, origin: '' }));
          }
          setLocationState({
            status: 'located',
            message: useAsOrigin
              ? 'Location obtained and set as the origin. It is not saved.'
              : 'Location obtained and map centered. Your origin is unchanged, and location is not saved.',
          });
        },
        (error) => {
          setLocationState(getLocationFailure(error));
        },
        {
          enableHighAccuracy: false,
          maximumAge: 60_000,
          timeout: 12_000,
        },
      );
    } catch {
      setLocationState({
        status: 'unavailable',
        message:
          'The browser could not start location retrieval. You can still search manually or set a map pin.',
      });
    }
  }

  function exploreMap() {
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    mapSectionRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
    requestLocation(false);
  }

  function setPin(point) {
    const coordinate = { lat: point.lat, lng: point.lng };
    const formatted = formatMapPin(coordinate);
    setPins((previous) => ({ ...previous, [pinTarget]: coordinate }));

    if (pinTarget === 'origin') {
      setOrigin(formatted);
      setFormErrors((previous) => ({ ...previous, origin: '' }));
    } else {
      setDestination(formatted);
      setFormErrors((previous) => ({ ...previous, destination: '' }));
    }

    setJourneyMessage('');
    setPinNotice(
      `${pinTarget === 'origin' ? 'Origin' : 'Destination'} pin set at ${formatCoordinates(
        coordinate,
      )}. This is a coordinate, not a verified stop.`,
    );
  }

  function setPinAtCenter() {
    if (mapCenter) setPin(mapCenter);
  }

  function findRide(event) {
    event.preventDefault();
    const errors = {};
    if (!origin.trim()) errors.origin = 'Enter an origin or choose a map pin.';
    if (!destination.trim()) {
      errors.destination = 'Enter a destination or choose a map pin.';
    }
    setFormErrors(errors);

    if (Object.keys(errors).length > 0) {
      setJourneyMessage('Add both places to continue.');
      document.getElementById(errors.origin ? 'origin' : 'destination')?.focus();
      return;
    }

    setJourneyMessage(
      transitData.status === 'ready'
        ? 'Journey search is not connected yet. You can inspect verified routes and boarding points on the map.'
        : 'Journey search is not connected yet, and verified route data is not loaded. This does not mean public transport service is absent.',
    );
  }

  const mapStatusMessage = {
    loading: 'Loading map tiles…',
    ready: 'Map tiles loaded.',
    error: 'Some map tiles did not load. Check your connection or try again.',
  }[mapStatus];

  return (
    <div className="app-shell">
      <header className="topbar">
        <p className="site-context">Bulacan commuter guide</p>
        <p className="preview-label">Development preview</p>
      </header>

      <main>
        <section className="page-intro" aria-labelledby="page-title">
          <h1 id="page-title" lang="fil">
            Saan punta natin?
          </h1>
          <p lang="fil">
            Ilagay ang pinanggalingan at pupuntahan. Makikita rito ang biyahe
            kapag may nasuring datos na available.
          </p>
        </section>

        <div className="home-layout">
          <section className="journey-sheet" aria-labelledby="journey-title">
            <h2 id="journey-title">Plan a public transport route</h2>
            <p className="section-lead">
              Search places, landmarks, terminals, or stops.
            </p>

            <form className="journey-form" onSubmit={findRide} noValidate>
              <PlaceField
                id="origin"
                label="Origin"
                translation="Pinagmulan"
                value={origin}
                placeholder="Where are you starting?"
                options={DEVELOPMENT_PLACES}
                error={formErrors.origin}
                onChange={(value) => changePlace('origin', value)}
              />
              <button
                className="location-button"
                type="button"
                disabled={isLocating}
                onClick={() => requestLocation(true)}
              >
                {isLocating && locationForOrigin
                  ? 'Getting location…'
                  : 'Use current location'}
              </button>

              <PlaceField
                id="destination"
                label="Destination"
                translation="Pupuntahan"
                value={destination}
                placeholder="City, landmark, terminal, or stop"
                options={DEVELOPMENT_PLACES}
                error={formErrors.destination}
                onChange={(value) => changePlace('destination', value)}
              />

              <div className="journey-actions">
                <button className="button button-primary" type="submit">
                  Hanap ng ruta
                </button>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={isLocating}
                  onClick={exploreMap}
                >
                  {isLocating && !locationForOrigin
                    ? 'Getting location…'
                    : 'Explore map'}
                </button>
              </div>
              <p className="location-optional">
                Location is optional. Search manually or choose a map pin.
              </p>
            </form>

            {locationState.message && (
              <p
                className={`feedback-message feedback-${locationState.status}`}
                role="status"
                aria-live="polite"
                aria-busy={isLocating}
              >
                {locationState.message}
              </p>
            )}
            {journeyMessage && (
              <p className="feedback-message feedback-info" role="status">
                {journeyMessage}
              </p>
            )}
            <p className="fixture-note">
            Place suggestions are development fixtures only, not verified
            stops. Journey search and fare data are not connected.
            </p>
          </section>

          <section
            className="map-sheet"
            aria-labelledby="map-title"
            ref={mapSectionRef}
          >
            <div className="map-heading">
              <div>
                <h2 id="map-title">Explore the map</h2>
                <p className="section-lead">
                  Verified direction-specific routes appear here when available.
                </p>
              </div>
              <span className="map-state-label">
                {transitData.status === 'ready'
                  ? 'Verified route layer'
                  : 'Bulacan overview'}
              </span>
            </div>

            <section className="route-browser" aria-label="Mapped public transport routes">
              <h3>Mapped public transport routes</h3>
              {transitData.status === 'loading' && (
                <p className="route-data-message" role="status" aria-live="polite">
                  Loading verified route data…
                </p>
              )}
              {(transitData.status === 'error' ||
                transitData.status === 'unavailable') && (
                <div className="route-data-message" role="alert">
                  <p>
                    Transit data is unavailable
                    {transitData.error ? `: ${transitData.error}` : '.'}
                  </p>
                  {onRetry && (
                    <button
                      className="text-button"
                      type="button"
                      onClick={onRetry}
                    >
                      Retry connection
                    </button>
                  )}
                </div>
              )}
              {transitData.status === 'empty' && (
                <p className="route-data-message">
                No verified route directions are loaded yet. This incomplete
                map does not mean that no service exists.
                </p>
              )}
              {transitData.status === 'ready' && (
                <>
                  <label className="route-select-label" htmlFor="mapped-route">
                    Select a route
                  </label>
                  <select
                    id="mapped-route"
                    className="route-select"
                    value={selectedRouteId}
                    onChange={(event) => onRouteSelect(event.target.value)}
                  >
                    {transitCatalog.routes.map((route) => (
                      <option key={route.id} value={route.id}>
                        {route.name}
                      </option>
                    ))}
                  </select>
                  <label className="route-select-label" htmlFor="mapped-pattern">
                    Select a direction
                  </label>
                  <select
                    id="mapped-pattern"
                    className="route-select"
                    value={selectedPatternId}
                    onChange={(event) => onPatternSelect(event.target.value)}
                  >
                    {transitCatalog.patterns.map((pattern) => {
                      return (
                        <option key={pattern.id} value={pattern.id}>
                          {pattern.directionLabel
                            ? `${pattern.directionLabel} — ${pattern.headsign}`
                            : pattern.headsign}
                        </option>
                      );
                    })}
                  </select>
                  {transitCatalog.patterns.length === 0 &&
                    selectedRoute?.patternCount > 0 && (
                      <p className="route-data-message" role="status">
                        Loading published directions…
                      </p>
                    )}
                  {selectedPattern && selectedRoute && (
                    <div className="route-detail" aria-live="polite">
                      <dl className="route-facts">
                        <div>
                          <dt>Route</dt>
                          <dd>{selectedRoute.name}</dd>
                        </div>
                        <div>
                          <dt>Direction / destination sign</dt>
                          <dd>
                            {selectedPattern.directionLabel
                              ? `${selectedPattern.directionLabel} — ${selectedPattern.headsign}`
                              : selectedPattern.headsign}
                          </dd>
                        </div>
                        <div>
                          <dt>Mode</dt>
                          <dd>{selectedRoute.mode}</dd>
                        </div>
                        <div>
                          <dt>Vehicle class</dt>
                          <dd>{selectedRoute.vehicleClass}</dd>
                        </div>
                        <div>
                          <dt>Evidence</dt>
                          <dd>{selectedRoute.evidence}</dd>
                        </div>
                        {selectedRoute.verifiedAt && (
                          <div>
                            <dt>Verified on</dt>
                            <dd>{selectedRoute.verifiedAt}</dd>
                          </div>
                        )}
                      </dl>
                      {selectedRoute.sourceRefs?.length > 0 && (
                        <p className="route-point-note">
                          Route sources: {selectedRoute.sourceRefs.join('; ')}
                        </p>
                      )}
                      {selectedPattern.notes && (
                        <p className="route-point-note">{selectedPattern.notes}</p>
                      )}
                      {selectedPattern.sourceRefs?.length > 0 && (
                        <p className="route-point-note">
                          Direction sources: {selectedPattern.sourceRefs.join('; ')}
                        </p>
                      )}
                      <h4>Boarding points in order</h4>
                      {selectedBoardingPoints.length > 0 ? (
                        <ol className="route-boarding-list">
                          {selectedBoardingPoints.map((point) => (
                            <li key={`${point.id}-${point.order}`}>
                              <span className="route-point-name">{point.name}</span>
                              <span className="route-point-kind">
                                {point.kind.replace(/_/g, ' ')}
                              </span>
                              {point.boardingInstructions && (
                                <span className="route-point-note">
                                  {point.boardingInstructions}
                                </span>
                              )}
                              {point.observedAt && (
                                <span className="route-point-note">
                                  Observed {point.observedAt}
                                </span>
                              )}
                              {point.sourceRefs?.length > 0 && (
                                <span className="route-point-note">
                                  Sources: {point.sourceRefs.join('; ')}
                                </span>
                              )}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="route-data-message">
                          No boarding points are mapped for this direction.
                        </p>
                      )}
                      {shapeState.status === 'loading' && (
                        <p className="route-data-message" role="status">
                          Loading this route shape…
                        </p>
                      )}
                      {shapeState.status === 'error' && (
                        <p className="route-data-message" role="alert">
                          Route geometry could not be loaded: {shapeState.error}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            <fieldset className="pin-target">
              <legend>Set the next map pin as</legend>
              <label>
                <input
                  type="radio"
                  name="pin-target"
                  value="origin"
                  checked={pinTarget === 'origin'}
                  onChange={() => setPinTarget('origin')}
                />
                Origin
              </label>
              <label>
                <input
                  type="radio"
                  name="pin-target"
                  value="destination"
                  checked={pinTarget === 'destination'}
                  onChange={() => setPinTarget('destination')}
                />
                Destination
              </label>
              <button
                className="pin-center-button"
                type="button"
                onClick={setPinAtCenter}
              >
                Set pin at map center
              </button>
            </fieldset>

            <MapCanvas
              currentLocation={currentLocation}
              pins={pins}
              retryKey={mapRetryKey}
              onPinSelect={setPin}
              onCenterChange={setMapCenter}
              onTileStatus={setMapStatus}
              routeGeometry={shapeState.feature}
              fitRouteKey={fitRouteKey}
              boardingPoints={selectedBoardingPoints}
            />

            <div className="map-feedback">
              <p className="map-status" role="status" aria-live="polite">
                {mapStatusMessage}
              </p>
              {mapStatus === 'error' && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    setMapStatus('loading');
                    setMapRetryKey((current) => current + 1);
                  }}
                >
                  Retry map tiles
                </button>
              )}
            </div>

            <p className="map-instructions" id="map-instructions">
              Tap or click the map to place a pin. For keyboard use, focus the
              map and pan with the arrow keys, then choose “Set pin at map
              center.” Pins are coordinates, not named or verified stops.
            </p>

            <ul className="map-legend" aria-label="Map markers">
              {shapeState.feature && (
                <>
                  <li>
                    <span className="legend-mark legend-route" aria-hidden="true" />
                    Selected route direction
                  </li>
                  <li>
                    <span className="legend-mark legend-boarding" aria-hidden="true" />
                    Numbered boarding point
                  </li>
                </>
              )}
              <li>
                <span className="legend-mark legend-user" aria-hidden="true" />
                Your position
              </li>
              <li>
                <span className="legend-mark legend-origin" aria-hidden="true" />
                Origin pin
              </li>
              <li>
                <span
                  className="legend-mark legend-destination"
                  aria-hidden="true"
                />
                Destination pin
              </li>
            </ul>

            {pinNotice && (
              <p className="pin-notice" role="status" aria-live="polite">
                {pinNotice}
              </p>
            )}
            {(pins.origin || pins.destination) && (
              <ul className="pin-summary" aria-label="Selected map pins">
                {pins.origin && (
                  <li>
                    Origin pin <span>{formatCoordinates(pins.origin)}</span>
                  </li>
                )}
                {pins.destination && (
                  <li>
                    Destination pin{' '}
                    <span>{formatCoordinates(pins.destination)}</span>
                  </li>
                )}
              </ul>
            )}

            <p className="coverage-note">
              {transitData.status === 'ready'
                ? 'Only verified mapped directions are shown. Areas without a mapped route are not evidence that no service exists.'
                : transitData.status === 'error' ||
                    transitData.status === 'unavailable'
                  ? 'Verified route data could not be loaded. The blank route layer does not mean that no service exists.'
                  : 'No verified route directions are loaded yet. The blank route layer does not mean that no service exists.'}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
