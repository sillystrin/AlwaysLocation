import {
  calculateBearing,
  degreesToCardinal,
  degreesToCardinalFull,
  haversineMeters,
  relativeArrowAngle,
} from './geo';
import { decodeMortonHash, encodeMortonHash } from './mortonHash';

export interface Waypoint {
  hash: string;
  lat: number;
  lon: number;
  timestamp: number;
  label?: string;
}

export interface RetraceGuidance {
  targetHash: string;
  targetLat: number;
  targetLon: number;
  targetIndex: number; // 0 = trailhead / parked car
  distanceMeters: number;
  directToStartMeters: number;
  bearingDegrees: number; // 0-360° from True North
  relativeArrowDegrees: number; // Adjusted for phone compass heading
  cardinalDirection: string;
  cardinalFull: string;
  remainingWaypoints: number;
  arrivedAtStart: boolean;
}

export interface TrackerPosition {
  lat: number;
  lon: number;
  accuracy: number;
  heading: number | null;
  timestamp: number;
}

export interface TrackerState {
  isRecording: boolean;
  isRetracing: boolean;
  isSimulated: boolean;
  waypoints: Waypoint[]; // Remaining active breadcrumbs (stack toward trailhead)
  recordedTrail: Waypoint[]; // Full trail recorded during this walk (immutable during retrace)
  currentPosition: TrackerPosition | null;
  currentHash: string | null;
  currentHeading: number;
  compassActive: boolean;
  totalWalkedMeters: number;
  stepThresholdMeters: number;
  guidance: RetraceGuidance | null;
  lastSavedAt: number | null;
  error?: string;
  lastEvent?: string;
}

interface PersistedWalk {
  waypoints: Waypoint[];
  recordedTrail: Waypoint[];
  currentPosition: TrackerPosition | null;
  totalWalkedMeters: number;
  isRetracing: boolean;
  isSimulated: boolean;
  stepThresholdMeters: number;
  lastSavedAt: number;
}

export const STORAGE_KEY = 'lighthouse_trail_waypoints_v2';
export const DEFAULT_STEP_THRESHOLD_METERS = 15; // ~20 average walking steps
export const WAYPOINT_REACHED_METERS = 8; // ~26 ft (~15-26 ft outdoor GPS bubble)
export const MAX_GPS_ACCURACY_METERS = 35; // Ignore wild GPS spikes

export class BreadcrumbTracker {
  private waypoints: Waypoint[] = [];
  private recordedTrail: Waypoint[] = [];
  private watchId: number | null = null;
  private isRetracing = false;
  private isSimulated = false;
  private currentHeading = 0;
  private compassActive = false;
  private compassHandler: ((event: DeviceOrientationEvent) => void) | null = null;
  private currentPosition: TrackerPosition | null = null;
  private totalWalkedMeters = 0;
  private stepThresholdMeters = DEFAULT_STEP_THRESHOLD_METERS;
  private lastSavedAt: number | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private lastError: string | undefined;
  private lastEvent: string | undefined;
  private encodeHash: (lat: number, lon: number) => string;
  private decodeHash: (hash: string) => { lat: number; lon: number } | null;
  private onUpdate: (state: TrackerState) => void;
  private storage: Storage | null;

  constructor(
    encodeHash: (lat: number, lon: number) => string = encodeMortonHash,
    onUpdate: (state: TrackerState) => void,
    options?: {
      decodeHash?: (hash: string) => { lat: number; lon: number } | null;
      storage?: Storage | null;
    }
  ) {
    this.encodeHash = encodeHash;
    this.decodeHash = options?.decodeHash ?? decodeMortonHash;
    this.onUpdate = onUpdate;
    this.storage =
      options?.storage !== undefined
        ? options.storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    this.loadFromStorage();
  }

  /** Return current snapshot without mutating state */
  public getState(): TrackerState {
    const guidance = this.isRetracing && this.currentPosition
      ? this.computeRetraceGuidance(
          this.currentPosition.lat,
          this.currentPosition.lon,
          false
        )
      : null;

    return {
      isRecording: (this.watchId !== null || this.isSimulated) && !this.isRetracing,
      isRetracing: this.isRetracing,
      isSimulated: this.isSimulated,
      waypoints: [...this.waypoints],
      recordedTrail: [...this.recordedTrail],
      currentPosition: this.currentPosition ? { ...this.currentPosition } : null,
      currentHash: this.currentPosition
        ? this.encodeHash(this.currentPosition.lat, this.currentPosition.lon)
        : this.recordedTrail.length > 0
          ? this.recordedTrail[this.recordedTrail.length - 1].hash
          : null,
      currentHeading: Math.round(this.currentHeading),
      compassActive: this.compassActive,
      totalWalkedMeters: this.totalWalkedMeters,
      stepThresholdMeters: this.stepThresholdMeters,
      guidance,
      lastSavedAt: this.lastSavedAt,
      error: this.lastError,
      lastEvent: this.lastEvent,
    };
  }

  /** Configure how many meters between breadcrumb drops (default 15m ≈ 20 steps) */
  public setStepThreshold(meters: number): void {
    const clamped = Math.min(100, Math.max(5, Math.round(meters)));
    this.stepThresholdMeters = clamped;
    this.saveToStorage();
    this.emitState();
  }

  /** Start recording live GPS breadcrumbs every ~20 steps */
  public async startWalk(): Promise<void> {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.lastError = 'Geolocation is not supported on this device. Try Practice Walk to test offline.';
      this.emitState();
      return;
    }

    this.waypoints = [];
    this.recordedTrail = [];
    this.totalWalkedMeters = 0;
    this.isRetracing = false;
    this.isSimulated = false;
    this.lastError = undefined;
    this.lastEvent = 'Walk started — waiting for GPS fix.';
    this.saveToStorage();
    await this.requestWakeLock();
    this.startWatchingGPS();
    this.emitState();
  }

  /** Start a simulated offline walk without requiring hardware GPS */
  public startSimulatedWalk(initial: TrackerPosition): void {
    this.stopWatchingGPS();
    this.waypoints = [];
    this.recordedTrail = [];
    this.totalWalkedMeters = 0;
    this.isRetracing = false;
    this.isSimulated = true;
    this.lastError = undefined;
    this.lastEvent = 'Practice walk started — trailhead locked.';
    this.ingestPosition(initial);
  }

  /** Switch to reverse guidance mode using stored Morton hashes */
  public startRetrace(): void {
    if (this.waypoints.length === 0) {
      if (this.recordedTrail.length > 0) {
        // Restore full stack from recorded trail if user already finished retracing once
        this.waypoints = [...this.recordedTrail];
      } else {
        this.lastError = 'No recorded walk found to retrace.';
        this.emitState();
        return;
      }
    }

    this.isRetracing = true;
    this.lastError = undefined;
    this.lastEvent = 'Retrace mode active — follow the arrow back to start.';

    if (!this.isSimulated) {
      void this.startCompassListener();
      if (this.watchId === null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        this.startWatchingGPS();
      }
    }

    const initialGuidance = this.currentPosition
      ? this.computeRetraceGuidance(
          this.currentPosition.lat,
          this.currentPosition.lon,
          true
        )
      : undefined;

    this.saveToStorage();
    this.emitState(initialGuidance);
  }

  /** Resume forward recording from current position without wiping the trail */
  public resumeWalk(): void {
    if (this.recordedTrail.length === 0) {
      return;
    }
    this.waypoints = [...this.recordedTrail];
    this.isRetracing = false;
    this.lastError = undefined;
    this.lastEvent = 'Resumed recording forward breadcrumbs.';
    if (!this.isSimulated && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      this.startWatchingGPS();
    }
    this.saveToStorage();
    this.emitState();
  }

  /** Manually drop a named waypoint pin right now */
  public dropManualBreadcrumb(label?: string): boolean {
    if (!this.currentPosition) {
      this.lastError = 'No position fix yet — start a walk or practice walk first.';
      this.emitState();
      return false;
    }

    const { lat, lon, timestamp } = this.currentPosition;
    const hash = this.encodeHash(lat, lon);
    const wp: Waypoint = {
      hash,
      lat,
      lon,
      timestamp,
      label: label?.trim() || `Pin ${this.recordedTrail.length + 1}`,
    };

    const prev = this.recordedTrail[this.recordedTrail.length - 1];
    if (prev) {
      this.totalWalkedMeters += haversineMeters(prev.lat, prev.lon, lat, lon);
    }

    this.recordedTrail.push(wp);
    this.waypoints.push(wp);
    this.lastError = undefined;
    this.lastEvent = `Dropped waypoint ${hash}.`;
    this.saveToStorage();
    this.emitState();
    return true;
  }

  /** Set device/manual compass heading (0-360°) */
  public setManualHeading(headingDegrees: number): void {
    this.currentHeading = ((headingDegrees % 360) + 360) % 360;
    this.emitState();
  }

  /** Stop GPS watching, compass listener, and release wake lock while keeping saved trail */
  public stopAll(): void {
    this.stopWatchingGPS();
    this.stopCompassListener();
    this.isRetracing = false;
    this.isSimulated = false;
    this.releaseWakeLock();
    this.lastEvent = 'Tracking paused. Trail saved offline.';
    this.saveToStorage();
    this.emitState();
  }

  /** Clear all stored breadcrumbs and reset state */
  public clearTrail(): void {
    this.stopWatchingGPS();
    this.stopCompassListener();
    this.waypoints = [];
    this.recordedTrail = [];
    this.currentPosition = null;
    this.totalWalkedMeters = 0;
    this.isRetracing = false;
    this.isSimulated = false;
    this.lastSavedAt = null;
    this.lastError = undefined;
    this.lastEvent = 'Saved trail cleared.';
    this.releaseWakeLock();
    try {
      this.storage?.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    this.emitState();
  }

  /** Process a live or simulated GPS position sample */
  public ingestPosition(pos: TrackerPosition): void {
    const { lat, lon, accuracy, heading } = pos;

    // Fallback to movement heading when magnetometer isn't active
    if (!this.compassActive && heading !== null && Number.isFinite(heading)) {
      this.currentHeading = ((heading % 360) + 360) % 360;
    }

    // Filter out inaccurate GPS jumps once trailhead exists
    if (accuracy > MAX_GPS_ACCURACY_METERS && this.recordedTrail.length > 0) {
      this.lastEvent = `Ignored noisy GPS fix (±${Math.round(accuracy)} m).`;
      this.emitState();
      return;
    }

    this.currentPosition = pos;
    this.lastError = undefined;

    if (!this.isRetracing) {
      this.recordStepIfNeeded(lat, lon, pos.timestamp);
      this.emitState();
    } else {
      const guidance = this.computeRetraceGuidance(lat, lon, true);
      this.emitState(guidance);
    }
  }

  /** Request device compass permission (iOS 13+) and attach orientation listener */
  public async startCompassListener(): Promise<boolean> {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return false;
    }

    if (this.compassHandler) {
      return true;
    }

    const DOE = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof DOE.requestPermission === 'function') {
      try {
        const result = await DOE.requestPermission();
        if (result !== 'granted') {
          this.compassActive = false;
          this.emitState();
          return false;
        }
      } catch {
        this.compassActive = false;
        this.emitState();
        return false;
      }
    }

    const handler = (event: DeviceOrientationEvent) => {
      const webkitHeading = (
        event as DeviceOrientationEvent & { webkitCompassHeading?: number }
      ).webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        this.currentHeading = ((webkitHeading % 360) + 360) % 360;
        this.compassActive = true;
        this.emitState();
      } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        this.currentHeading = (360 - event.alpha) % 360;
        this.compassActive = true;
        this.emitState();
      }
    };

    this.compassHandler = handler;
    window.addEventListener('deviceorientation', handler, true);
    return true;
  }

  private stopCompassListener(): void {
    if (this.compassHandler && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.compassHandler, true);
    }
    this.compassHandler = null;
    this.compassActive = false;
  }

  private startWatchingGPS(): void {
    this.stopWatchingGPS();
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        this.ingestPosition({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
          timestamp: pos.timestamp || Date.now(),
        });
      },
      (err) => {
        this.lastError = `GPS unavailable: ${err.message}. You can use Practice Walk to test offline.`;
        this.emitState();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 12000,
      }
    );
  }

  private stopWatchingGPS(): void {
    if (
      this.watchId !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(this.watchId);
    }
    this.watchId = null;
  }

  private recordStepIfNeeded(lat: number, lon: number, timestamp: number): void {
    const last = this.recordedTrail[this.recordedTrail.length - 1];

    if (!last) {
      const wp: Waypoint = {
        hash: this.encodeHash(lat, lon),
        lat,
        lon,
        timestamp,
        label: 'Start / Parked',
      };
      this.recordedTrail.push(wp);
      this.waypoints.push(wp);
      this.lastEvent = `Trailhead locked at ${wp.hash}.`;
      this.saveToStorage();
      return;
    }

    const segmentMeters = haversineMeters(last.lat, last.lon, lat, lon);
    if (segmentMeters >= this.stepThresholdMeters) {
      const wp: Waypoint = {
        hash: this.encodeHash(lat, lon),
        lat,
        lon,
        timestamp,
      };
      this.recordedTrail.push(wp);
      this.waypoints.push(wp);
      this.totalWalkedMeters += segmentMeters;
      this.lastEvent = `Breadcrumb #${this.recordedTrail.length} saved (${wp.hash}).`;
      this.saveToStorage();
    }
  }

  private computeRetraceGuidance(
    currentLat: number,
    currentLon: number,
    allowPop: boolean
  ): RetraceGuidance {
    if (this.waypoints.length === 0) {
      return {
        targetHash: 'START',
        targetLat: currentLat,
        targetLon: currentLon,
        targetIndex: 0,
        distanceMeters: 0,
        directToStartMeters: 0,
        bearingDegrees: 0,
        relativeArrowDegrees: 0,
        cardinalDirection: 'N',
        cardinalFull: 'North',
        remainingWaypoints: 0,
        arrivedAtStart: true,
      };
    }

    // Decode the stored Morton hash back into coordinates as the primary offline truth
    const resolveCoords = (wp: Waypoint) =>
      this.decodeHash(wp.hash) ?? { lat: wp.lat, lon: wp.lon };

    let target = this.waypoints[this.waypoints.length - 1];
    let targetCoords = resolveCoords(target);
    let distance = haversineMeters(
      currentLat,
      currentLon,
      targetCoords.lat,
      targetCoords.lon
    );

    let poppedCount = 0;
    if (allowPop) {
      while (distance <= WAYPOINT_REACHED_METERS && this.waypoints.length > 1) {
        this.waypoints.pop();
        poppedCount += 1;
        target = this.waypoints[this.waypoints.length - 1];
        targetCoords = resolveCoords(target);
        distance = haversineMeters(
          currentLat,
          currentLon,
          targetCoords.lat,
          targetCoords.lon
        );
      }

      if (poppedCount > 0) {
        this.saveToStorage();
        this.triggerHaptic([60]);
        this.lastEvent = `Reached breadcrumb — heading to ${target.hash}.`;
      }
    }

    const startWp = this.recordedTrail[0] ?? this.waypoints[0];
    const startCoords = resolveCoords(startWp);
    const directToStartMeters = haversineMeters(
      currentLat,
      currentLon,
      startCoords.lat,
      startCoords.lon
    );

    const arrivedAtStart =
      this.waypoints.length === 1 && distance <= WAYPOINT_REACHED_METERS;
    if (arrivedAtStart && allowPop) {
      this.triggerHaptic([100, 60, 140]);
      this.lastEvent = 'Arrived back at your starting trailhead.';
    }

    const bearing = calculateBearing(
      currentLat,
      currentLon,
      targetCoords.lat,
      targetCoords.lon
    );
    const relativeArrow = relativeArrowAngle(bearing, this.currentHeading);

    return {
      targetHash: target.hash,
      targetLat: targetCoords.lat,
      targetLon: targetCoords.lon,
      targetIndex: Math.max(0, this.waypoints.length - 1),
      distanceMeters: Math.round(distance),
      directToStartMeters: Math.round(directToStartMeters),
      bearingDegrees: Math.round(bearing),
      relativeArrowDegrees: Math.round(relativeArrow),
      cardinalDirection: degreesToCardinal(bearing),
      cardinalFull: degreesToCardinalFull(bearing),
      remainingWaypoints: this.waypoints.length,
      arrivedAtStart,
    };
  }

  private triggerHaptic(pattern: number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore if unsupported
    }
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // Ignore if battery saver blocks wake lock
    }
  }

  private releaseWakeLock(): void {
    if (this.wakeLock) {
      this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
  }

  private saveToStorage(): void {
    if (!this.storage) return;
    try {
      const now = Date.now();
      this.lastSavedAt = now;
      const payload: PersistedWalk = {
        waypoints: this.waypoints,
        recordedTrail: this.recordedTrail,
        currentPosition: this.currentPosition,
        totalWalkedMeters: this.totalWalkedMeters,
        isRetracing: this.isRetracing,
        isSimulated: this.isSimulated,
        stepThresholdMeters: this.stepThresholdMeters,
        lastSavedAt: now,
      };
      this.storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Handle storage quota errors silently
    }
  }

  private loadFromStorage(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedWalk>;
      if (Array.isArray(parsed.recordedTrail)) {
        this.recordedTrail = parsed.recordedTrail;
      }
      if (Array.isArray(parsed.waypoints)) {
        this.waypoints = parsed.waypoints;
      } else if (this.recordedTrail.length > 0) {
        this.waypoints = [...this.recordedTrail];
      }
      if (typeof parsed.totalWalkedMeters === 'number') {
        this.totalWalkedMeters = parsed.totalWalkedMeters;
      }
      if (typeof parsed.stepThresholdMeters === 'number') {
        this.stepThresholdMeters = parsed.stepThresholdMeters;
      }
      if (typeof parsed.isRetracing === 'boolean' && this.waypoints.length > 0) {
        this.isRetracing = parsed.isRetracing;
      }
      if (typeof parsed.isSimulated === 'boolean') {
        this.isSimulated = parsed.isSimulated;
      }
      if (typeof parsed.lastSavedAt === 'number') {
        this.lastSavedAt = parsed.lastSavedAt;
      }
      if (parsed.currentPosition && typeof parsed.currentPosition.lat === 'number') {
        this.currentPosition = parsed.currentPosition;
      } else if (this.recordedTrail.length > 0) {
        const last = this.recordedTrail[this.recordedTrail.length - 1];
        this.currentPosition = {
          lat: last.lat,
          lon: last.lon,
          accuracy: 5,
          heading: null,
          timestamp: last.timestamp,
        };
      }
    } catch {
      this.waypoints = [];
      this.recordedTrail = [];
    }
  }

  private emitState(guidanceOverride?: RetraceGuidance): void {
    const base = this.getState();
    this.onUpdate(
      guidanceOverride ? { ...base, guidance: guidanceOverride } : base
    );
  }
}
