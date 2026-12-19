import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  ListChecks,
  Map as MapIcon,
  Moon,
  Play,
  RotateCcw,
  ShieldAlert,
  StepBack,
  StepForward,
  Sun,
  WifiOff,
} from 'lucide-react';
import { BreadcrumbLog } from './components/BreadcrumbLog';
import { CompassDial } from './components/CompassDial';
import { DualLocationCard } from './components/DualLocationCard';
import { EmergencyPanel } from './components/EmergencyPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TrailMapCanvas } from './components/TrailMapCanvas';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  BreadcrumbTracker,
  type TrackerState,
} from './lib/breadcrumbTracker';
import { buildDemoTrail } from './lib/demoTrail';
import type { DistanceUnit } from './lib/geo';
import { encodeMortonHash } from './lib/mortonHash';

type AppTab = 'compass' | 'map' | 'log' | 'emergency';

const PREFS_KEY = 'lighthouse_prefs_v1';

function loadPrefs(): { unit: DistanceUnit; darkMode: boolean } {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{ unit: DistanceUnit; darkMode: boolean }>;
      return {
        unit: parsed.unit === 'm' ? 'm' : 'ft',
        darkMode: Boolean(parsed.darkMode),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { unit: 'ft', darkMode: false };
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [unit, setUnit] = useState<DistanceUnit>(initialPrefs.unit);
  const [darkMode, setDarkMode] = useState<boolean>(initialPrefs.darkMode);
  const [activeTab, setActiveTab] = useState<AppTab>('compass');
  const [decoderPrefill, setDecoderPrefill] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [simIndex, setSimIndex] = useState(0);
  const [autoWalking, setAutoWalking] = useState(false);

  const isOnline = useOnlineStatus();
  const demoSteps = useMemo(() => buildDemoTrail(), []);
  const toastTimerRef = useRef<number | null>(null);

  const trackerRef = useRef<BreadcrumbTracker | null>(null);
  const [trackerState, setTrackerState] = useState<TrackerState>(() => {
    const instance = new BreadcrumbTracker(encodeMortonHash, () => {});
    return instance.getState();
  });

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify({ unit, darkMode }));
    } catch {
      // ignore
    }
  }, [darkMode, unit]);

  // Mount single live BreadcrumbTracker instance
  useEffect(() => {
    const tracker = new BreadcrumbTracker(encodeMortonHash, (nextState) => {
      setTrackerState(nextState);
    });
    trackerRef.current = tracker;
    setTrackerState(tracker.getState());

    // Keep simIndex synchronized if a simulated trail was restored from localStorage
    const restored = tracker.getState();
    if (restored.isSimulated && restored.recordedTrail.length > 0) {
      setSimIndex(Math.min(demoSteps.length - 1, restored.recordedTrail.length - 1));
    }

    return () => {
      tracker.stopAll();
    };
  }, [demoSteps.length]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2400);
  }, []);

  const handleCopyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(`${label} copied`);
      } catch {
        showToast(`Ready to copy: ${text}`);
      }
    },
    [showToast]
  );

  // Auto-advance timer for Practice Walk simulator
  useEffect(() => {
    if (!autoWalking || !trackerState.isSimulated) return;
    const timer = window.setInterval(() => {
      setSimIndex((prev) => {
        const tracker = trackerRef.current;
        if (!tracker) return prev;

        if (!tracker.getState().isRetracing) {
          const next = prev + 1;
          if (next >= demoSteps.length) {
            setAutoWalking(false);
            showToast('Practice trail complete — tap Retrace Steps');
            return prev;
          }
          const step = demoSteps[next];
          tracker.ingestPosition({
            lat: step.lat,
            lon: step.lon,
            accuracy: step.accuracy,
            heading: step.heading,
            timestamp: Date.now(),
          });
          return next;
        }

        // Retrace mode walks backwards toward index 0
        const nextBack = prev - 1;
        if (nextBack < 0) {
          setAutoWalking(false);
          return 0;
        }
        const step = demoSteps[nextBack];
        const prevStep = demoSteps[prev];
        const reverseHeading = ((prevStep.heading + 180) % 360);
        tracker.ingestPosition({
          lat: step.lat,
          lon: step.lon,
          accuracy: step.accuracy,
          heading: reverseHeading,
          timestamp: Date.now(),
        });
        if (nextBack === 0) {
          setAutoWalking(false);
          showToast('Back at trailhead start');
        }
        return nextBack;
      });
    }, 900);

    return () => window.clearInterval(timer);
  }, [autoWalking, trackerState.isSimulated, demoSteps, showToast]);

  const handleStartLiveWalk = useCallback(async () => {
    setAutoWalking(false);
    setSimIndex(0);
    await trackerRef.current?.startWalk();
  }, []);

  const handleStartPracticeWalk = useCallback(() => {
    const first = demoSteps[0];
    setAutoWalking(false);
    setSimIndex(0);
    trackerRef.current?.startSimulatedWalk({
      lat: first.lat,
      lon: first.lon,
      accuracy: first.accuracy,
      heading: first.heading,
      timestamp: Date.now(),
    });
    setActiveTab('compass');
    showToast('Practice walk started — tap Next Step or Auto Walk');
  }, [demoSteps, showToast]);

  const handleSimStepForward = useCallback(() => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    const next = Math.min(demoSteps.length - 1, simIndex + 1);
    if (next === simIndex) {
      showToast('End of practice trail — tap Retrace Steps');
      return;
    }
    const step = demoSteps[next];
    setSimIndex(next);
    tracker.ingestPosition({
      lat: step.lat,
      lon: step.lon,
      accuracy: step.accuracy,
      heading: step.heading,
      timestamp: Date.now(),
    });
  }, [demoSteps, simIndex, showToast]);

  const handleSimStepBack = useCallback(() => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    const prevIdx = Math.max(0, simIndex - 1);
    const step = demoSteps[prevIdx];
    const heading = (demoSteps[simIndex].heading + 180) % 360;
    setSimIndex(prevIdx);
    tracker.ingestPosition({
      lat: step.lat,
      lon: step.lon,
      accuracy: step.accuracy,
      heading,
      timestamp: Date.now(),
    });
  }, [demoSteps, simIndex]);

  const handleStartRetrace = useCallback(() => {
    setAutoWalking(false);
    trackerRef.current?.startRetrace();
    setActiveTab('compass');
  }, []);

  const handleStop = useCallback(() => {
    setAutoWalking(false);
    trackerRef.current?.stopAll();
  }, []);

  const handleResumeWalk = useCallback(() => {
    setAutoWalking(false);
    trackerRef.current?.resumeWalk();
  }, []);

  const handleDropPin = useCallback(() => {
    const ok = trackerRef.current?.dropManualBreadcrumb();
    if (ok) showToast('Breadcrumb pin saved');
  }, [showToast]);

  const handleClearTrail = useCallback(() => {
    setAutoWalking(false);
    setSimIndex(0);
    trackerRef.current?.clearTrail();
    showToast('Saved trail cleared');
  }, [showToast]);

  const handleInspectHash = useCallback((hash: string) => {
    setDecoderPrefill(hash);
    setActiveTab('emergency');
  }, []);

  const handleTopPrimaryAction = () => {
    if (trackerState.isRecording) {
      handleStartRetrace();
    } else if (trackerState.isRetracing) {
      handleStop();
    } else {
      void handleStartLiveWalk();
    }
  };

  const navItems: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof Compass }> = [
    { id: 'compass', label: 'Compass', shortLabel: 'Compass', icon: Compass },
    { id: 'map', label: 'Trail Map', shortLabel: 'Trail', icon: MapIcon },
    { id: 'log', label: 'Breadcrumbs', shortLabel: 'Log', icon: ListChecks },
    { id: 'emergency', label: 'Emergency', shortLabel: 'SOS', icon: ShieldAlert },
  ];

  const hasTrail = trackerState.recordedTrail.length > 0;

  return (
    <div
      id="top"
      className="min-h-screen bg-[#F5F4F0] text-[#111618] transition-colors dark:bg-[#0D1113] dark:text-[#F1F3F2]"
    >
      {/* Top Bar Contract: exactly 3 zones (wordmark — 4 nav links — 1 primary action) */}
      <header className="sticky top-0 z-30 border-b border-[#DDD9CE] bg-[#F5F4F0]/95 backdrop-blur-md dark:border-[#293338] dark:bg-[#0D1113]/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('compass');
            }}
            className="font-display text-2xl font-bold tracking-tight text-[#111618] whitespace-nowrap shrink-0 dark:text-[#F1F3F2]"
          >
            Lighthouse
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-6 md:flex"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9480F] ${
                    active
                      ? 'text-[#111618] underline decoration-[#D9480F] decoration-2 underline-offset-8 dark:text-[#F1F3F2]'
                      : 'text-[#4D575C] hover:text-[#111618] dark:text-[#9BA6AB] dark:hover:text-[#F1F3F2]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleTopPrimaryAction}
            className={`inline-flex min-h-[38px] items-center justify-center rounded-lg px-4 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 ${
              trackerState.isRecording
                ? 'bg-[#D9480F] hover:bg-[#B83A0B]'
                : trackerState.isRetracing
                  ? 'bg-[#111618] hover:bg-[#2B3337] dark:bg-[#F1F3F2] dark:text-[#0D1113]'
                  : 'bg-[#111618] hover:bg-[#2B3337] dark:bg-[#D9480F] dark:hover:bg-[#B83A0B]'
            }`}
          >
            {trackerState.isRecording
              ? 'Retrace Steps'
              : trackerState.isRetracing
                ? 'Pause'
                : 'Start Walk'}
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-7xl px-4 pt-4 pb-24 sm:px-6 md:pb-12 lg:px-8">
        {/* Field toolbar: intro line + unit/spacing/theme/PWA utility controls */}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-[#DDD9CE] pb-3 dark:border-[#293338]">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#111618] sm:text-4xl dark:text-[#F1F3F2]">
              {activeTab === 'emergency'
                ? 'Emergency Location Card'
                : activeTab === 'log'
                  ? 'Breadcrumb Log'
                  : activeTab === 'map'
                    ? 'Offline Trail Plot'
                    : 'Breadcrumb Backtracker'}
            </h1>
            <p className="mt-0.5 text-sm text-[#4D575C] dark:text-[#9BA6AB]">
              Offline Morton-order location hashes · Saves locally every ~20 walking steps
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Step threshold control */}
            <label className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-white px-2.5 text-xs text-[#4D575C] dark:border-[#293338] dark:bg-[#151B1E] dark:text-[#9BA6AB]">
              <span className="whitespace-nowrap">Drop</span>
              <select
                aria-label="Breadcrumb step threshold"
                value={trackerState.stepThresholdMeters}
                onChange={(e) => trackerRef.current?.setStepThreshold(Number(e.target.value))}
                className="bg-transparent font-semibold text-[#111618] focus:outline-none dark:text-[#F1F3F2]"
              >
                <option value={10}>10m (~13 steps)</option>
                <option value={15}>15m (~20 steps)</option>
                <option value={20}>20m (~27 steps)</option>
                <option value={30}>30m (~40 steps)</option>
              </select>
            </label>

            {/* Unit segmented toggle */}
            <div
              className="inline-flex items-center rounded-lg bg-[#ECEAE3] p-0.5 dark:bg-[#1D2529]"
              role="group"
              aria-label="Distance units"
            >
              <button
                type="button"
                onClick={() => setUnit('ft')}
                className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                  unit === 'ft'
                    ? 'bg-white text-[#111618] shadow-xs dark:bg-[#0D1113] dark:text-[#F1F3F2]'
                    : 'text-[#4D575C] hover:text-[#111618] dark:text-[#9BA6AB]'
                }`}
              >
                ft
              </button>
              <button
                type="button"
                onClick={() => setUnit('m')}
                className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                  unit === 'm'
                    ? 'bg-white text-[#111618] shadow-xs dark:bg-[#0D1113] dark:text-[#F1F3F2]'
                    : 'text-[#4D575C] hover:text-[#111618] dark:text-[#9BA6AB]'
                }`}
              >
                m
              </button>
            </div>

            <PWAInstallButton />

            {/* Light / Night Mode toggle */}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to daylight mode' : 'Switch to night mode'}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#DDD9CE] bg-white text-[#111618] transition-colors hover:border-[#111618] dark:border-[#293338] dark:bg-[#151B1E] dark:text-[#F1F3F2] dark:hover:border-[#F1F3F2]"
            >
              {darkMode ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Practice Walk Simulator strip (only visible when simulating or invited quietly) */}
        {trackerState.isSimulated ? (
          <div
            data-testid="simulator-bar"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDD9CE] bg-[#ECEAE3]/70 px-4 py-2 dark:border-[#293338] dark:bg-[#151B1E]"
          >
            <div className="text-xs font-medium text-[#111618] tabular-nums dark:text-[#F1F3F2]">
              Practice Walk active · Point {simIndex + 1} of {demoSteps.length}
              {trackerState.isRetracing ? ' · Stepping back to start' : ' · Stepping forward'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSimStepBack}
                disabled={simIndex <= 0}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#DDD9CE] bg-white px-2.5 text-xs font-semibold text-[#111618] hover:border-[#111618] disabled:opacity-40 whitespace-nowrap dark:border-[#293338] dark:bg-[#1D2529] dark:text-[#F1F3F2]"
              >
                <StepBack className="h-3.5 w-3.5" aria-hidden="true" />
                Step Back
              </button>
              <button
                type="button"
                onClick={handleSimStepForward}
                disabled={simIndex >= demoSteps.length - 1}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#DDD9CE] bg-white px-2.5 text-xs font-semibold text-[#111618] hover:border-[#111618] disabled:opacity-40 whitespace-nowrap dark:border-[#293338] dark:bg-[#1D2529] dark:text-[#F1F3F2]"
              >
                <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
                Next Step
              </button>
              <button
                type="button"
                onClick={() => setAutoWalking((a) => !a)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#111618] px-3 text-xs font-semibold text-white hover:bg-[#2B3337] whitespace-nowrap dark:bg-[#D9480F]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {autoWalking ? 'Pause Auto' : 'Auto Walk'}
              </button>
            </div>
          </div>
        ) : (
          !trackerState.isRecording &&
          !trackerState.isRetracing &&
          !hasTrail && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDD9CE] bg-white px-4 py-2.5 dark:border-[#293338] dark:bg-[#151B1E]">
              <p className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">
                Testing indoors without moving? Run a simulated Cascade Foothills trail to preview automatic Morton hash drops and reverse compass guidance.
              </p>
              <button
                type="button"
                onClick={handleStartPracticeWalk}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#ECEAE3] px-3.5 text-xs font-semibold text-[#111618] transition-colors hover:bg-[#DDD9CE] whitespace-nowrap shrink-0 dark:bg-[#1D2529] dark:text-[#F1F3F2] dark:hover:bg-[#293338]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Practice Walk
              </button>
            </div>
          )
        )}

        {/* Active Views */}
        {activeTab === 'compass' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <CompassDial
                  state={trackerState}
                  unit={unit}
                  onStartWalk={() => void handleStartLiveWalk()}
                  onStartRetrace={handleStartRetrace}
                  onStop={handleStop}
                  onResumeWalk={handleResumeWalk}
                  onDropPin={handleDropPin}
                  onRequestCompass={() => void trackerRef.current?.startCompassListener()}
                  onManualHeadingChange={(h) => trackerRef.current?.setManualHeading(h)}
                  onCopyHash={(hash, label) => void handleCopyText(hash, label)}
                />
              </div>
              <div className="space-y-4 lg:col-span-5">
                <TrailMapCanvas
                  state={trackerState}
                  unit={unit}
                  darkMode={darkMode}
                />
                <DualLocationCard
                  state={trackerState}
                  onCopyHash={(hash, label) => void handleCopyText(hash, label)}
                  onOpenEmergency={() => setActiveTab('emergency')}
                />
              </div>
            </div>

            <div className="hidden md:block">
              <BreadcrumbLog
                state={trackerState}
                unit={unit}
                onCopyHash={(hash, label) => void handleCopyText(hash, label)}
                onInspectHash={handleInspectHash}
                onClearTrail={handleClearTrail}
                onStartPracticeWalk={handleStartPracticeWalk}
              />
            </div>
          </div>
        )}

        {activeTab === 'map' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <TrailMapCanvas
                state={trackerState}
                unit={unit}
                darkMode={darkMode}
                tall
              />
            </div>
            <div className="space-y-6 lg:col-span-4">
              <DualLocationCard
                state={trackerState}
                onCopyHash={(hash, label) => void handleCopyText(hash, label)}
                onOpenEmergency={() => setActiveTab('emergency')}
              />
              {hasTrail && (
                <button
                  type="button"
                  onClick={handleStartRetrace}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#D9480F] px-5 py-3 text-sm font-semibold text-white hover:bg-[#B83A0B]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retrace Steps Back to Start
                </button>
              )}
            </div>
          </div>
        )}

        {activeTab === 'log' && (
          <BreadcrumbLog
            state={trackerState}
            unit={unit}
            onCopyHash={(hash, label) => void handleCopyText(hash, label)}
            onInspectHash={handleInspectHash}
            onClearTrail={handleClearTrail}
            onStartPracticeWalk={handleStartPracticeWalk}
          />
        )}

        {activeTab === 'emergency' && (
          <EmergencyPanel
            state={trackerState}
            unit={unit}
            prefilledHash={decoderPrefill}
            onCopyText={(text, label) => void handleCopyText(text, label)}
          />
        )}

        {/* Quiet offline info note */}
        <footer className="mt-10 border-t border-[#DDD9CE] pt-4 text-xs text-[#4D575C] dark:border-[#293338] dark:text-[#9BA6AB]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Lighthouse · All coordinates and Morton-order hashes stay strictly on this device.
            </span>
            <span>
              {trackerState.lastSavedAt
                ? `Last saved locally at ${new Date(trackerState.lastSavedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Ready for zero-signal backcountry use'}
            </span>
          </div>
        </footer>
      </main>

      {/* Offline network banner (real navigator.onLine state only) */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 left-4 z-40 inline-flex items-center gap-2 rounded-lg bg-[#111618] px-3 py-2 text-xs font-medium text-white shadow-md md:bottom-4 dark:bg-[#F1F3F2] dark:text-[#0D1113]"
        >
          <WifiOff className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
          Offline Mode — Local GPS and hashes active
        </div>
      )}

      {/* Copy / event toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-20 z-50 rounded-xl bg-[#111618] px-4 py-2.5 text-xs font-semibold text-white shadow-lg md:bottom-6 dark:bg-[#F1F3F2] dark:text-[#0D1113]"
        >
          {toast}
        </div>
      )}

      {/* Mobile thumb-zone bottom navigation bar (hidden on md+ desktop) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-[#DDD9CE] bg-[#F5F4F0]/95 pb-safe backdrop-blur-md md:hidden dark:border-[#293338] dark:bg-[#0D1113]/95"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? item.id === 'emergency'
                      ? 'text-[#B91C1C] dark:text-[#F87171]'
                      : 'text-[#D9480F]'
                    : 'text-[#4D575C] dark:text-[#9BA6AB]'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
