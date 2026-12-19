import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBearing,
  degreesToCardinal,
  degreesToCardinalFull,
  destinationPoint,
  formatCoordinates,
  formatDistance,
  haversineMeters,
  relativeArrowAngle,
} from './geo';

test('haversineMeters computes accurate short hiking distances', () => {
  const start = { lat: 47.4912, lon: -121.7485 };
  const target = destinationPoint(start.lat, start.lon, 15, 0);
  const dist = haversineMeters(start.lat, start.lon, target.lat, target.lon);
  assert.ok(Math.abs(dist - 15) < 0.05, `Expected ~15m, got ${dist}`);
});

test('calculateBearing matches cardinal azimuths', () => {
  const origin = { lat: 47.0, lon: -121.0 };
  const north = destinationPoint(origin.lat, origin.lon, 50, 0);
  const east = destinationPoint(origin.lat, origin.lon, 50, 90);
  const south = destinationPoint(origin.lat, origin.lon, 50, 180);
  const west = destinationPoint(origin.lat, origin.lon, 50, 270);

  assert.ok(Math.abs(calculateBearing(origin.lat, origin.lon, north.lat, north.lon) - 0) < 0.1);
  assert.ok(Math.abs(calculateBearing(origin.lat, origin.lon, east.lat, east.lon) - 90) < 0.1);
  assert.ok(Math.abs(calculateBearing(origin.lat, origin.lon, south.lat, south.lon) - 180) < 0.1);
  assert.ok(Math.abs(calculateBearing(origin.lat, origin.lon, west.lat, west.lon) - 270) < 0.1);
});

test('degreesToCardinal and relativeArrowAngle wrap cleanly', () => {
  assert.equal(degreesToCardinal(0), 'N');
  assert.equal(degreesToCardinal(315), 'NW');
  assert.equal(degreesToCardinalFull(315), 'Northwest');
  assert.equal(degreesToCardinal(358), 'N');
  assert.equal(relativeArrowAngle(10, 350), 20);
  assert.equal(relativeArrowAngle(350, 10), 340);
});

test('formatDistance handles feet, miles, meters, and km', () => {
  assert.equal(formatDistance(15, 'ft').combined, '49 ft');
  assert.equal(formatDistance(1609.34, 'ft').combined, '1.00 mi');
  assert.equal(formatDistance(15, 'm').combined, '15 m');
  assert.equal(formatDistance(1500, 'm').combined, '1.50 km');
});

test('formatCoordinates renders hemisphere labels', () => {
  assert.equal(formatCoordinates(47.4912, -121.7485), '47.49120° N, 121.74850° W');
});
