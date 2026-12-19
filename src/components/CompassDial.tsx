import React from 'react';
import { Check, Compass, Navigation, RotateCcw } from 'lucide-react';
import type { TrackerState } from '../lib/breadcrumbTracker';
import {
  degreesToCardinal,
  formatDistance,
  haversineMeters,
  metersToSteps,
  type DistanceUnit,
} from '../lib/geo';

interface CompassDialProps {
  state: TrackerState;
  unit: DistanceUnit;
  onStartWalk: () => void;
  onStartRetrace: () => void;
  onStop: () => void;
  onResumeWalk: () => void;
  onDropPin: () => void;
  onRequestCompass: () => void;
  onManualHeadingChange: (heading: number) => void;
  onCopyHash: (hash: string, label: string) => void;
}

const MAJOR_TICKS = Array.from({ length: 72 }, (_, i) => i * 5);

export const CompassDial: React.FC<CompassDialProps> = ({
  state,
  unit,
  onStartWalk,
  onStartRetrace,
  onStop,
  onResumeWalk,
  onDropPin,
  onRequestCompass,
  onManualHeadingChange,
  onCopyHash,
}) => {
  const {
    isRecording,
    isRetracing,
    recordedTrail,
    currentPosition,
    currentHash,
    currentHeading,
    guidance,
    stepThresholdMeters,
  } = state;

  const hasTrail = recordedTrail.length > 0;
  const startWp = recordedTrail[0] ?? null;
  const lastWp = recordedTrail[recordedTrail.length - 1] ?? null;

  // Distance since last dropped breadcrumb (for next-drop progress meter)
  const metersSinceLastDrop =
    currentPosition && lastWp
      ? haversineMeters(lastWp.lat, lastWp.lon, currentPosition.lat, currentPosition.lon)
      : 0;
  const nextDropProgress = Math.min(
    100,
    Math.round((metersSinceLastDrop / Math.max(1, stepThresholdMeters)) * 100)
  );
  const metersRemainingToDrop = Math.max(0, stepThresholdMeters - metersSinceLastDrop);

  // Straight-line distance from start when not retracing
  const directToStart =
    currentPosition && startWp
      ? haversineMeters(currentPosition.lat, currentPosition.lon, startWp.lat, startWp.lon)
      : 0;

  const arrived = Boolean(guidance?.arrivedAtStart);
  const arrowRotation = guidance ? guidance.relativeArrowDegrees : (360 - currentHeading) % 360;
  const targetDistance = guidance ? formatDistance(guidance.distanceMeters, unit) : null;
  const directFormatted = formatDistance(
    guidance ? guidance.directToStartMeters : directToStart,
    unit
  );

  const modeLabel = arrived
    ? 'Arrived at trailhead'
    : isRetracing
      ? 'Retracing steps back to start'
      : isRecording
        ? state.isSimulated
          ? 'Practice walk recording'
          : 'Live walk recording'
        : hasTrail
          ? 'Walk paused and saved offline'
          : 'Ready to record offline walk';

  const dialAccentColor = arrived
    ? '#1B5E42'
    : isRetracing
      ? '#D9480F'
      : isRecording
        ? '#111618'
        : '#4D575C';

  return (
    <section
      aria-label="Compass and backtracker controls"
      data-testid="compass-panel"
      data-mode={arrived ? 'arrived' : isRetracing ? 'retracing' : isRecording ? 'recording' : 'idle'}
      className="flex flex-col rounded-2xl border border-[#DDD9CE] bg-white p-5 sm:p-6 dark:border-[#293338] dark:bg-[#151B1E]"
    >
      {/* Top quiet metadata line */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] pb-3 dark:border-[#222B30]">
        <div className="flex items-center gap-2 text-sm font-medium text-[#111618] dark:text-[#F1F3F2]">
          {arrived ? (
            <Check className="h-4 w-4 text-[#1B5E42] dark:text-[#34D399]" aria-hidden="true" />
          ) : isRetracing ? (
            <RotateCcw className="h-4 w-4 text-[#D9480F]" aria-hidden="true" />
          ) : (
            <Compass className="h-4 w-4 text-[#4D575C] dark:text-[#9BA6AB]" aria-hidden="true" />
          )}
          <span>{modeLabel}</span>
        </div>
        <div className="text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
          {isRetracing && guidance
            ? `${guidance.remainingWaypoints} left of ${recordedTrail.length}`
            : hasTrail
              ? `${recordedTrail.length} ${recordedTrail.length === 1 ? 'breadcrumb' : 'breadcrumbs'}`
              : `Drop every ${formatDistance(stepThresholdMeters, unit).combined}`}
        </div>
      </div>

      {/* Compass instrument + guidance readout */}
      <div className="mt-4 flex flex-col items-center">
        <div className="relative h-56 w-56 sm:h-60 sm:w-60">
          <svg
            viewBox="0 0 280 280"
            className="h-full w-full select-none"
            role="img"
            aria-label={
              arrived
                ? 'Compass confirming arrival at starting trailhead'
                : guidance
                  ? `Compass pointing ${guidance.cardinalFull}, ${guidance.bearingDegrees} degrees`
                  : `Compass heading ${currentHeading} degrees ${degreesToCardinal(currentHeading)}`
            }
          >
            {/* Outer housing ring */}
            <circle
              cx="140"
              cy="140"
              r="132"
              className="fill-[#F5F4F0] stroke-[#DDD9CE] dark:fill-[#0D1113] dark:stroke-[#293338]"
              strokeWidth="1.5"
            />
            <circle
              cx="140"
              cy="140"
              r="116"
              className="fill-white stroke-[#ECEAE3] dark:fill-[#151B1E] dark:stroke-[#222B30]"
              strokeWidth="1"
            />

            {/* Rotating compass rose (rotates opposite device heading so N stays north) */}
            <g
              transform={`rotate(${-currentHeading} 140 140)`}
              style={{ transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            >
              {MAJOR_TICKS.map((deg) => {
                const isCardinal = deg % 90 === 0;
                const isMid = deg % 45 === 0 && !isCardinal;
                const isTen = deg % 15 === 0 && !isMid && !isCardinal;
                const innerR = isCardinal ? 99 : isMid ? 103 : isTen ? 106 : 109;
                const outerR = 113;
                const rad = ((deg - 90) * Math.PI) / 180;
                const x1 = 140 + Math.cos(rad) * innerR;
                const y1 = 140 + Math.sin(rad) * innerR;
                const x2 = 140 + Math.cos(rad) * outerR;
                const y2 = 140 + Math.sin(rad) * outerR;

                return (
                  <line
                    key={deg}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    className={
                      deg === 0
                        ? 'stroke-[#D9480F]'
                        : isCardinal
                          ? 'stroke-[#111618] dark:stroke-[#F1F3F2]'
                          : 'stroke-[#B5B0A4] dark:stroke-[#47545B]'
                    }
                    strokeWidth={isCardinal ? 2.4 : isMid ? 1.8 : 1}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>

            {/* Upright cardinal letters anchored at rotated compass positions */}
            {([
              { label: 'N', deg: 0, color: 'fill-[#D9480F] font-bold text-[17px]' },
              { label: 'E', deg: 90, color: 'fill-[#4D575C] font-semibold text-[15px] dark:fill-[#9BA6AB]' },
              { label: 'S', deg: 180, color: 'fill-[#4D575C] font-semibold text-[15px] dark:fill-[#9BA6AB]' },
              { label: 'W', deg: 270, color: 'fill-[#4D575C] font-semibold text-[15px] dark:fill-[#9BA6AB]' },
            ] as const).map((cardinal) => {
              const rad = ((cardinal.deg - currentHeading - 90) * Math.PI) / 180;
              const tx = 140 + Math.cos(rad) * 84;
              const ty = 140 + Math.sin(rad) * 84;
              return (
                <text
                  key={cardinal.label}
                  x={tx}
                  y={ty}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`font-display tracking-wider ${cardinal.color}`}
                  style={{ transition: 'x 180ms ease-out, y 180ms ease-out' }}
                >
                  {cardinal.label}
                </text>
              );
            })}

            {/* Fixed top lubber mark (phone forward direction) */}
            <polygon points="140,12 134,24 146,24" className="fill-[#111618] dark:fill-[#F1F3F2]" />

            {/* Retrace arrival ring or directional arrow */}
            {arrived ? (
              <g>
                <circle
                  cx="140"
                  cy="140"
                  r="64"
                  fill="#1B5E42"
                  fillOpacity="0.12"
                  stroke="#1B5E42"
                  strokeWidth="3"
                />
                <path
                  d="M114 141L132 159L168 121"
                  fill="none"
                  stroke="#1B5E42"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="dark:stroke-[#34D399]"
                />
              </g>
            ) : (
              <g
                transform={`rotate(${arrowRotation} 140 140)`}
                style={{ transition: 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)' }}
              >
                <line
                  x1="140"
                  y1="196"
                  x2="140"
                  y2="160"
                  stroke={isRetracing ? '#D9480F' : '#9BA6AB'}
                  strokeWidth="3"
                  strokeDasharray="4 6"
                  strokeLinecap="round"
                />
                <path
                  d="M140 62L168 158L140 139L112 158L140 62Z"
                  fill={isRetracing ? dialAccentColor : 'currentColor'}
                  className={
                    isRetracing
                      ? ''
                      : 'text-[#111618] dark:text-[#F1F3F2]'
                  }
                />
                <circle
                  cx="140"
                  cy="140"
                  r="7"
                  className="fill-white stroke-[#111618] dark:fill-[#151B1E] dark:stroke-[#F1F3F2]"
                  strokeWidth="2.5"
                />
              </g>
            )}
          </svg>
        </div>

        {/* Dominant distance / direction instruction */}
        <div className="mt-3 text-center">
          {arrived ? (
            <>
              <div
                className="font-display text-4xl font-bold tracking-tight text-[#1B5E42] sm:text-5xl dark:text-[#34D399]"
                data-testid="arrival-heading"
              >
                Back at Start
              </div>
              <p className="mt-1 text-sm text-[#4D575C] dark:text-[#9BA6AB]">
                Within {directFormatted.combined} of your starting trailhead hash
              </p>
            </>
          ) : isRetracing && guidance && targetDistance ? (
            <>
              <div
                className="font-display text-5xl font-bold tracking-tight text-[#111618] tabular-nums sm:text-6xl dark:text-[#F1F3F2]"
                data-testid="retrace-distance"
              >
                {targetDistance.value} {targetDistance.unitLabel}{' '}
                <span className="text-[#D9480F]">{guidance.cardinalFull}</span>
              </div>
              <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2 text-sm text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
                <span>Walk toward</span>
                <button
                  type="button"
                  onClick={() => onCopyHash(guidance.targetHash, 'Target waypoint')}
                  className="font-mono font-semibold text-[#111618] underline decoration-[#DDD9CE] underline-offset-4 hover:decoration-[#D9480F] dark:text-[#F1F3F2] dark:decoration-[#293338]"
                >
                  {guidance.targetHash}
                </button>
                <span aria-hidden="true">·</span>
                <span>{guidance.bearingDegrees}° true</span>
                <span aria-hidden="true">·</span>
                <span>~{metersToSteps(guidance.distanceMeters)} steps</span>
              </p>
            </>
          ) : (
            <>
              <div className="font-display text-5xl font-bold tracking-tight text-[#111618] tabular-nums sm:text-6xl dark:text-[#F1F3F2]">
                {currentHeading}°{' '}
                <span className="text-[#4D575C] dark:text-[#9BA6AB]">
                  {degreesToCardinal(currentHeading)}
                </span>
              </div>
              <p className="mt-1 text-sm text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
                {hasTrail && currentHash ? (
                  <>
                    Current code{' '}
                    <button
                      type="button"
                      onClick={() => onCopyHash(currentHash, 'Current location')}
                      className="font-mono font-semibold text-[#111618] underline decoration-[#DDD9CE] underline-offset-4 hover:decoration-[#D9480F] dark:text-[#F1F3F2] dark:decoration-[#293338]"
                    >
                      {currentHash}
                    </button>
                    {' · '}
                    {directFormatted.combined} from start
                  </>
                ) : (
                  'Offline GPS encodes a Morton hash every ~20 walking steps'
                )}
              </p>
            </>
          )}
        </div>

        {/* Heading calibration slider (handy on desktop or without magnetometer) */}
        {!state.compassActive && (
          <div className="mt-4 flex w-full max-w-xs items-center gap-3 text-xs text-[#4D575C] dark:text-[#9BA6AB]">
            <label htmlFor="heading-dial-slider" className="shrink-0 whitespace-nowrap">
              Heading
            </label>
            <input
              id="heading-dial-slider"
              type="range"
              min={0}
              max={359}
              value={currentHeading}
              onChange={(e) => onManualHeadingChange(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-[#ECEAE3] accent-[#D9480F] dark:bg-[#222B30]"
            />
            <button
              type="button"
              onClick={onRequestCompass}
              className="shrink-0 whitespace-nowrap font-medium text-[#111618] underline decoration-[#DDD9CE] underline-offset-2 hover:text-[#D9480F] dark:text-[#F1F3F2]"
            >
              Use sensor
            </button>
          </div>
        )}
      </div>

      {/* Next breadcrumb progress bar (only while recording) */}
      {isRecording && (
        <div className="mt-5 border-t border-[#ECEAE3] pt-4 dark:border-[#222B30]">
          <div className="flex items-center justify-between text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
            <span>Next automatic breadcrumb</span>
            <span>
              {formatDistance(metersRemainingToDrop, unit).combined} remaining (~
              {metersToSteps(metersRemainingToDrop)} steps)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ECEAE3] dark:bg-[#222B30]">
            <div
              className="h-full rounded-full bg-[#D9480F] transition-transform duration-200"
              style={{
                transformOrigin: 'left center',
                transform: `scaleX(${nextDropProgress / 100})`,
              }}
            />
          </div>
        </div>
      )}

      {/* Primary actions inside easy thumb reach */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {!isRecording && !isRetracing && (
          <>
            <button
              type="button"
              onClick={onStartWalk}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#111618] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#2B3337] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9480F] whitespace-nowrap dark:bg-[#F1F3F2] dark:text-[#0D1113] dark:hover:bg-white"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              {hasTrail ? 'Start New Walk' : 'Start Walk'}
            </button>
            <button
              type="button"
              onClick={onStartRetrace}
              disabled={!hasTrail}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#D9480F] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B83A0B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9480F] disabled:cursor-not-allowed disabled:bg-[#ECEAE3] disabled:text-[#8A9499] whitespace-nowrap dark:disabled:bg-[#1D2529] dark:disabled:text-[#657077]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Retrace Steps
            </button>
          </>
        )}

        {isRecording && (
          <>
            <button
              type="button"
              onClick={onStartRetrace}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#D9480F] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B83A0B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9480F] whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Retrace Steps
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onDropPin}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#DDD9CE] bg-white px-3 py-3 text-sm font-semibold text-[#111618] transition-colors hover:border-[#111618] whitespace-nowrap dark:border-[#293338] dark:bg-[#1D2529] dark:text-[#F1F3F2] dark:hover:border-[#F1F3F2]"
              >
                Drop Pin
              </button>
              <button
                type="button"
                onClick={onStop}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#DDD9CE] bg-white px-3 py-3 text-sm font-semibold text-[#4D575C] transition-colors hover:border-[#111618] hover:text-[#111618] whitespace-nowrap dark:border-[#293338] dark:bg-[#1D2529] dark:text-[#9BA6AB] dark:hover:text-[#F1F3F2]"
              >
                Pause
              </button>
            </div>
          </>
        )}

        {isRetracing && (
          <>
            <button
              type="button"
              onClick={onResumeWalk}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#DDD9CE] bg-white px-5 py-3 text-sm font-semibold text-[#111618] transition-colors hover:border-[#111618] whitespace-nowrap dark:border-[#293338] dark:bg-[#1D2529] dark:text-[#F1F3F2] dark:hover:border-[#F1F3F2]"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Resume Walk
            </button>
            <button
              type="button"
              onClick={onStop}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#111618] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#2B3337] whitespace-nowrap dark:bg-[#F1F3F2] dark:text-[#0D1113] dark:hover:bg-white"
            >
              {arrived ? 'Finish & Keep Log' : 'Pause Retrace'}
            </button>
          </>
        )}
      </div>

      {/* Inline guidance metrics footer */}
      <div className="mt-4 grid grid-cols-3 gap-4 border-t border-[#ECEAE3] pt-3.5 text-center tabular-nums dark:border-[#222B30]">
        <div>
          <div className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">Walked</div>
          <div className="mt-0.5 font-display text-2xl font-bold text-[#111618] dark:text-[#F1F3F2]">
            {formatDistance(state.totalWalkedMeters, unit).combined}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">To Start</div>
          <div className="mt-0.5 font-display text-2xl font-bold text-[#111618] dark:text-[#F1F3F2]">
            {hasTrail ? directFormatted.combined : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">GPS Fix</div>
          <div className="mt-0.5 font-display text-2xl font-bold text-[#111618] dark:text-[#F1F3F2]">
            {currentPosition
              ? `±${formatDistance(currentPosition.accuracy, unit).combined}`
              : '—'}
          </div>
        </div>
      </div>

      {state.error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B] dark:bg-[#2D1414] dark:text-[#FCA5A5]"
        >
          {state.error}
        </p>
      )}
    </section>
  );
};
