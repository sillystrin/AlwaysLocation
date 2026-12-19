export type DistanceUnit = 'ft' | 'm';

const EARTH_RADIUS_METERS = 6371000;
const METERS_TO_FEET = 3.280839895;
const FEET_PER_MILE = 5280;

const CARDINAL_SHORT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const CARDINAL_FULL = [
  'North',
  'Northeast',
  'East',
  'Southeast',
  'South',
  'Southwest',
  'West',
  'Northwest',
] as const;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Great-circle distance in meters between two WGS84 coordinates */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;
  const clamped = Math.min(1, Math.max(0, a));
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
}

/** Forward azimuth bearing in degrees (0-360, clockwise from True North) */
export function calculateBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const y = Math.sin(toRadians(lon2 - lon1)) * Math.cos(toRadians(lat2));
  const x =
    Math.cos(toRadians(lat1)) * Math.sin(toRadians(lat2)) -
    Math.sin(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.cos(toRadians(lon2 - lon1));
  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

/** Normalize an angle into [0, 360) */
export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Relative clockwise arrow rotation given target bearing and device heading */
export function relativeArrowAngle(bearingDeg: number, headingDeg: number): number {
  return normalizeDegrees(bearingDeg - headingDeg);
}

/** Short cardinal label (N, NE, E, SE, S, SW, W, NW) */
export function degreesToCardinal(deg: number): string {
  const index = Math.round(normalizeDegrees(deg) / 45) % 8;
  return CARDINAL_SHORT[index];
}

/** Full cardinal direction word for plain-language walking instructions */
export function degreesToCardinalFull(deg: number): string {
  const index = Math.round(normalizeDegrees(deg) / 45) % 8;
  return CARDINAL_FULL[index];
}

/** Format distance cleanly in imperial (ft/mi) or metric (m/km) */
export function formatDistance(meters: number, unit: DistanceUnit): {
  value: string;
  unitLabel: string;
  combined: string;
} {
  const safeMeters = Math.max(0, Number.isFinite(meters) ? meters : 0);

  if (unit === 'ft') {
    const feet = safeMeters * METERS_TO_FEET;
    if (feet >= FEET_PER_MILE * 0.25) {
      const miles = feet / FEET_PER_MILE;
      const value = miles >= 10 ? miles.toFixed(1) : miles.toFixed(2);
      return { value, unitLabel: 'mi', combined: `${value} mi` };
    }
    const rounded = Math.round(feet);
    return { value: String(rounded), unitLabel: 'ft', combined: `${rounded} ft` };
  }

  if (safeMeters >= 1000) {
    const km = safeMeters / 1000;
    const value = km >= 10 ? km.toFixed(1) : km.toFixed(2);
    return { value, unitLabel: 'km', combined: `${value} km` };
  }
  const rounded = Math.round(safeMeters);
  return { value: String(rounded), unitLabel: 'm', combined: `${rounded} m` };
}

/** Convert meters to approximate step count (average 0.75m hiking stride) */
export function metersToSteps(meters: number): number {
  return Math.max(0, Math.round(meters / 0.75));
}

/** Format decimal latitude/longitude with N/S and E/W hemispheres */
export function formatCoordinates(lat: number, lon: number, decimals = 5): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(decimals)}° ${latDir}, ${Math.abs(lon).toFixed(decimals)}° ${lonDir}`;
}

/** Offset a coordinate by distance (meters) and bearing (degrees) using spherical projection */
export function destinationPoint(
  lat: number,
  lon: number,
  distanceMeters: number,
  bearingDegrees: number
): { lat: number; lon: number } {
  const angularDist = distanceMeters / EARTH_RADIUS_METERS;
  const brng = toRadians(bearingDegrees);
  const lat1 = toRadians(lat);
  const lon1 = toRadians(lon);

  const sinLat2 =
    Math.sin(lat1) * Math.cos(angularDist) +
    Math.cos(lat1) * Math.sin(angularDist) * Math.cos(brng);
  const lat2 = Math.asin(Math.min(1, Math.max(-1, sinLat2)));

  const y = Math.sin(brng) * Math.sin(angularDist) * Math.cos(lat1);
  const x = Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2);
  const lon2 = lon1 + Math.atan2(y, x);

  return {
    lat: toDegrees(lat2),
    lon: ((toDegrees(lon2) + 540) % 360) - 180,
  };
}
