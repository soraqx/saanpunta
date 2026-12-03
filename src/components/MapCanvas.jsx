import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { BULACAN_OVERVIEW_CENTER } from '../location.js';
import { MAP_TILE_URL } from '../mapProvider.js';

const EMPTY_PINS = { origin: null, destination: null };

function updateCircleMarker(map, markers, name, position, style) {
  if (!position) {
    if (markers[name]) {
      markers[name].remove();
      delete markers[name];
    }
    return;
  }

  const latLng = [position.lat, position.lng];
  if (markers[name]) {
    markers[name].setLatLng(latLng);
    return;
  }

  markers[name] = L.circleMarker(latLng, style).addTo(map);
}

function numberedIcon(className, label) {
  return L.divIcon({
    className,
    html: `<span aria-hidden="true">${label}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export default function MapCanvas({
  currentLocation = null,
  pins = EMPTY_PINS,
  retryKey = 0,
  onPinSelect = () => {},
  onCenterChange = () => {},
  onTileStatus = () => {},
  interactionMode = 'pin',
  onMapAction = () => {},
  routeGeometry = null,
  fitRouteKey = null,
  boardingPoints = [],
  selectedPointId = null,
  onBoardingPointSelect = () => {},
  showVertices = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const markersRef = useRef({});
  const overlayLayerRef = useRef(null);
  const fittedRouteKeyRef = useRef(null);
  const callbacksRef = useRef({});

  callbacksRef.current = {
    onPinSelect,
    onCenterChange,
    onTileStatus,
    interactionMode,
    onMapAction,
    onBoardingPointSelect,
  };

  useEffect(() => {
    const map = L.map(containerRef.current, {
      center: [BULACAN_OVERVIEW_CENTER.lat, BULACAN_OVERVIEW_CENTER.lng],
      zoom: 9,
      minZoom: 7,
      maxZoom: 18,
      zoomControl: false,
      keyboard: true,
      attributionControl: true,
    });
    const tiles = L.tileLayer(MAP_TILE_URL, {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    L.control.zoom({ position: 'topright' }).addTo(map);
    tiles.on('loading', () => callbacksRef.current.onTileStatus('loading'));
    tiles.on('load', () => callbacksRef.current.onTileStatus('ready'));
    tiles.on('tileerror', () => callbacksRef.current.onTileStatus('error'));
    map.on('click', (event) => {
      const point = { lat: event.latlng.lat, lng: event.latlng.lng };
      if (callbacksRef.current.interactionMode === 'pin') {
        callbacksRef.current.onPinSelect(point);
      } else if (
        callbacksRef.current.interactionMode === 'draw' ||
        callbacksRef.current.interactionMode === 'point' ||
        callbacksRef.current.interactionMode === 'move-vertex' ||
        callbacksRef.current.interactionMode === 'move-point'
      ) {
        callbacksRef.current.onMapAction(point);
      }
    });
    map.on('moveend', () => {
      const center = map.getCenter();
      callbacksRef.current.onCenterChange({ lat: center.lat, lng: center.lng });
    });
    mapRef.current = map;
    tileLayerRef.current = tiles;
    callbacksRef.current.onCenterChange(BULACAN_OVERVIEW_CENTER);
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayLayerRef.current = null;
      markersRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (retryKey > 0 && tileLayerRef.current) {
      tileLayerRef.current.redraw();
    }
  }, [retryKey]);

  useEffect(() => {
    if (currentLocation && mapRef.current) {
      mapRef.current.setView(
        [currentLocation.lat, currentLocation.lng],
        14,
        { animate: false },
      );
    }
  }, [currentLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    updateCircleMarker(map, markersRef.current, 'user', currentLocation, {
      radius: 7,
      color: 'var(--color-ink)',
      weight: 2,
      fillColor: 'var(--color-ink)',
      fillOpacity: 1,
    });
    updateCircleMarker(map, markersRef.current, 'origin', pins.origin, {
      radius: 8,
      color: 'var(--color-sheet)',
      weight: 3,
      fillColor: 'var(--color-accent)',
      fillOpacity: 1,
    });
    updateCircleMarker(map, markersRef.current, 'destination', pins.destination, {
      radius: 8,
      color: 'var(--color-sheet)',
      weight: 3,
      fillColor: 'var(--color-accent-2)',
      fillOpacity: 1,
    });
  }, [currentLocation, pins]);

  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !fitRouteKey ||
      fitRouteKey === fittedRouteKeyRef.current ||
      routeGeometry?.geometry?.coordinates?.length < 2
    ) {
      return;
    }
    const bounds = L.geoJSON(routeGeometry).getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.12), { maxZoom: 13, animate: false });
      fittedRouteKeyRef.current = fitRouteKey;
    }
  }, [fitRouteKey, routeGeometry]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    overlayLayerRef.current?.remove();
    const overlay = L.layerGroup().addTo(map);
    overlayLayerRef.current = overlay;

    if (routeGeometry?.geometry?.type === 'LineString') {
      const accent = getComputedStyle(document.documentElement)
        .getPropertyValue('--color-accent')
        .trim();
      L.geoJSON(routeGeometry, {
        interactive: false,
        style: {
          color: accent || '#9b164f',
          opacity: 0.94,
          weight: 5,
          lineCap: 'round',
          lineJoin: 'round',
        },
      }).addTo(overlay);
    }

    boardingPoints.forEach((point) => {
      const marker = L.marker(
        [point.coordinates.lat, point.coordinates.lng],
        {
          icon: numberedIcon(
            `transit-point-marker${point.id === selectedPointId ? ' is-selected' : ''}`,
            point.order ?? 'P',
          ),
          title: point.name || 'Unfinished boarding-point record',
          keyboard: true,
          draggable: false,
          bubblingMouseEvents: false,
        },
      ).addTo(overlay);
      marker.on('click', (event) => {
        L.DomEvent.stopPropagation(event.originalEvent);
        callbacksRef.current.onBoardingPointSelect(point.id);
      });
      if (point.name) marker.bindTooltip(point.name);
    });

    const coordinates = routeGeometry?.geometry?.coordinates ?? [];
    if (showVertices) {
      coordinates.forEach(([lng, lat], index) => {
        const marker = L.marker([lat, lng], {
          icon: numberedIcon('route-vertex-marker', index + 1),
          title: `Route vertex ${index + 1}`,
          keyboard: true,
          draggable: false,
          bubblingMouseEvents: false,
        }).addTo(overlay);
        marker.on('click', (event) => {
          L.DomEvent.stopPropagation(event.originalEvent);
        });
      });
    }

    return () => {
      overlay.remove();
      if (overlayLayerRef.current === overlay) overlayLayerRef.current = null;
    };
  }, [
    routeGeometry,
    boardingPoints,
    selectedPointId,
    showVertices,
  ]);

  return (
    <div
      className="map-canvas"
      ref={containerRef}
      role="region"
      aria-label="Interactive Bulacan base map. Use the arrow keys to pan and the zoom controls to change scale."
      aria-describedby="map-instructions"
    />
  );
}
