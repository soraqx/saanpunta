import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocationFailure } from '../src/location.js';

test('permission denial keeps manual search and pin selection available', () => {
  assert.deepEqual(getLocationFailure({ code: 1 }), {
    status: 'denied',
    message:
      'Location permission was denied. You can still search manually or set a map pin.',
  });
});

test('other location failures use the unavailable state', () => {
  assert.deepEqual(getLocationFailure({ code: 2 }), {
    status: 'unavailable',
    message:
      'We could not get your location. You can still search manually or set a map pin.',
  });
});
