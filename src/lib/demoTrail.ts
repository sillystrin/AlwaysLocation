import { destinationPoint } from './geo';

export interface SimulatedStep {
  lat: number;
  lon: number;
  heading: number;
  accuracy: number;
}

/**
 * Deterministic forest ridge loop near Cascade Foothills trailhead (47.49120° N, 121.74850° W).
 * Each leg moves ~18m (~24 walking steps) so hikers testing on desktop can watch
 * passive breadcrumb drops, Morton-order encoding, and reverse compass guidance.
 */
const TRAILHEAD_LAT = 47.4912;
const TRAILHEAD_LON = -121.7485;

const LEG_PLAN: ReadonlyArray<{ bearing: number; distance: number }> = [
  { bearing: 22, distance: 18 },
  { bearing: 35, distance: 19 },
  { bearing: 52, distance: 18 },
  { bearing: 30, distance: 20 },
  { bearing: 12, distance: 17 },
  { bearing: 342, distance: 18 },
  { bearing: 318, distance: 20 },
  { bearing: 350, distance: 18 },
  { bearing: 28, distance: 19 },
  { bearing: 65, distance: 17 },
  { bearing: 88, distance: 19 },
];

export function buildDemoTrail(): SimulatedStep[] {
  const steps: SimulatedStep[] = [
    {
      lat: TRAILHEAD_LAT,
      lon: TRAILHEAD_LON,
      heading: LEG_PLAN[0].bearing,
      accuracy: 4,
    },
  ];

  let currentLat = TRAILHEAD_LAT;
  let currentLon = TRAILHEAD_LON;

  for (const leg of LEG_PLAN) {
    const next = destinationPoint(currentLat, currentLon, leg.distance, leg.bearing);
    steps.push({
      lat: next.lat,
      lon: next.lon,
      heading: leg.bearing,
      accuracy: 5,
    });
    currentLat = next.lat;
    currentLon = next.lon;
  }

  return steps;
}
