export const BULACAN_OVERVIEW_CENTER = {
  lat: 14.85,
  lng: 120.81,
};

export function getLocationFailure(error) {
  if (error?.code === 1) {
    return {
      status: 'denied',
      message: 'Location permission was denied. You can still search manually or set a map pin.',
    };
  }

  return {
    status: 'unavailable',
    message: 'We could not get your location. You can still search manually or set a map pin.',
  };
}

export function formatMapPin({ lat, lng }) {
  return `Map pin (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
}
