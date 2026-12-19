import test from 'node:test';
import assert from 'node:assert/strict';
import { BreadcrumbTracker, STORAGE_KEY, type TrackerState } from './breadcrumbTracker';
import { destinationPoint } from './geo';
import { encodeMortonHash } from './mortonHash';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('BreadcrumbTracker drops waypoints every 15m and filters wild GPS spikes', () => {
  const storage = createMemoryStorage();
  let latest: TrackerState | null = null;
  const tracker = new BreadcrumbTracker(encodeMortonHash, (s) => {
    latest = s;
  }, { storage });

  const p0 = { lat: 47.4912, lon: -121.7485 };
  tracker.startSimulatedWalk({ ...p0, accuracy: 4, heading: 0, timestamp: 1000 });
  assert.equal(tracker.getState().recordedTrail.length, 1);

  // Move only 6m (< 15m threshold) — should NOT drop a new breadcrumb
  const pSmall = destinationPoint(p0.lat, p0.lon, 6, 0);
  tracker.ingestPosition({ ...pSmall, accuracy: 5, heading: 0, timestamp: 2000 });
  assert.equal(tracker.getState().recordedTrail.length, 1);

  // Wild GPS spike (> 35m accuracy) — should be ignored
  const pSpike = destinationPoint(p0.lat, p0.lon, 120, 90);
  tracker.ingestPosition({ ...pSpike, accuracy: 80, heading: 90, timestamp: 3000 });
  assert.equal(tracker.getState().recordedTrail.length, 1);

  // Move 18m (>= 15m threshold) — SHOULD drop breadcrumb #2
  const p1 = destinationPoint(p0.lat, p0.lon, 18, 0);
  tracker.ingestPosition({ ...p1, accuracy: 4, heading: 0, timestamp: 4000 });
  assert.equal(tracker.getState().recordedTrail.length, 2);

  // Move another 18m north — SHOULD drop breadcrumb #3
  const p2 = destinationPoint(p1.lat, p1.lon, 18, 0);
  tracker.ingestPosition({ ...p2, accuracy: 4, heading: 0, timestamp: 5000 });
  assert.equal(tracker.getState().recordedTrail.length, 3);
  assert.ok(tracker.getState().totalWalkedMeters >= 35);
  assert.ok(storage.getItem(STORAGE_KEY));
  assert.ok(latest);
});

test('BreadcrumbTracker pops breadcrumbs on retrace and detects arrival at trailhead', () => {
  const storage = createMemoryStorage();
  const tracker = new BreadcrumbTracker(encodeMortonHash, () => {}, { storage });

  const p0 = { lat: 47.4912, lon: -121.7485 };
  const p1 = destinationPoint(p0.lat, p0.lon, 20, 0);
  const p2 = destinationPoint(p1.lat, p1.lon, 20, 0);

  tracker.startSimulatedWalk({ ...p0, accuracy: 4, heading: 0, timestamp: 1000 });
  tracker.ingestPosition({ ...p1, accuracy: 4, heading: 0, timestamp: 2000 });
  tracker.ingestPosition({ ...p2, accuracy: 4, heading: 0, timestamp: 3000 });
  assert.equal(tracker.getState().waypoints.length, 3);

  tracker.startRetrace();
  const gStart = tracker.getState().guidance;
  assert.ok(gStart);
  assert.equal(gStart.remainingWaypoints, 2); // p2 immediately popped on start since we're standing on p2
  assert.equal(gStart.cardinalDirection, 'S');
  assert.ok(Math.abs(gStart.distanceMeters - 20) <= 2);

  // Walk to p1 — should pop p1 and point south toward p0
  tracker.ingestPosition({ ...p1, accuracy: 4, heading: 180, timestamp: 4000 });
  const gMid = tracker.getState().guidance;
  assert.ok(gMid);
  assert.equal(gMid.remainingWaypoints, 1);
  assert.equal(gMid.targetHash, encodeMortonHash(p0.lat, p0.lon));
  assert.equal(gMid.arrivedAtStart, false);

  // Reach trailhead p0 — arrivedAtStart should flip true
  tracker.ingestPosition({ ...p0, accuracy: 4, heading: 180, timestamp: 5000 });
  const gEnd = tracker.getState().guidance;
  assert.ok(gEnd);
  assert.equal(gEnd.arrivedAtStart, true);
  assert.equal(tracker.getState().recordedTrail.length, 3); // full trail preserved!
});

test('BreadcrumbTracker persists and restores saved walk across reload', () => {
  const storage = createMemoryStorage();
  const t1 = new BreadcrumbTracker(encodeMortonHash, () => {}, { storage });
  const p0 = { lat: 47.4912, lon: -121.7485 };
  const p1 = destinationPoint(p0.lat, p0.lon, 20, 90);
  t1.startSimulatedWalk({ ...p0, accuracy: 4, heading: 90, timestamp: 1000 });
  t1.ingestPosition({ ...p1, accuracy: 4, heading: 90, timestamp: 2000 });

  const t2 = new BreadcrumbTracker(encodeMortonHash, () => {}, { storage });
  assert.equal(t2.getState().recordedTrail.length, 2);
  assert.equal(t2.getState().recordedTrail[0].hash, encodeMortonHash(p0.lat, p0.lon));
});
