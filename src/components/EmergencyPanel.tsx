import React, { useEffect, useState } from 'react';
import { Copy, Search, Share2 } from 'lucide-react';
import type { TrackerState } from '../lib/breadcrumbTracker';
import {
  calculateBearing,
  degreesToCardinalFull,
  formatCoordinates,
  formatDistance,
  haversineMeters,
  type DistanceUnit,
} from '../lib/geo';
import {
  decodeMortonHash,
  formatMortonHash,
  getCellResolutionMeters,
  hashToPhonetic,
  isValidMortonHash,
} from '../lib/mortonHash';

interface EmergencyPanelProps {
  state: TrackerState;
  unit: DistanceUnit;
  prefilledHash: string;
  onCopyText: (text: string, label: string) => void;
}

export const EmergencyPanel: React.FC<EmergencyPanelProps> = ({
  state,
  unit,
  prefilledHash,
  onCopyText,
}) => {
  const [hashInput, setHashInput] = useState(prefilledHash);
  const [submittedHash, setSubmittedHash] = useState(prefilledHash);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledHash) {
      setHashInput(prefilledHash);
      setSubmittedHash(prefilledHash);
      setDecodeError(null);
    }
  }, [prefilledHash]);

  const startWp = state.recordedTrail[0] ?? null;
  const currentHash = state.currentHash;
  const currentPos = state.currentPosition;

  const directBackMeters =
    currentPos && startWp
      ? haversineMeters(currentPos.lat, currentPos.lon, startWp.lat, startWp.lon)
      : null;
  const directBackBearing =
    currentPos && startWp
      ? calculateBearing(currentPos.lat, currentPos.lon, startWp.lat, startWp.lon)
      : null;

  const buildSOSSummary = () => {
    const lines = [
      'LIGHTHOUSE EMERGENCY LOCATION',
      `Current code: ${currentHash ?? 'Unavailable'}`,
      currentPos ? `Current GPS: ${formatCoordinates(currentPos.lat, currentPos.lon, 6)}` : null,
      startWp ? `Parked / start code: ${startWp.hash}` : null,
      startWp ? `Start GPS: ${formatCoordinates(startWp.lat, startWp.lon, 6)}` : null,
      `Breadcrumbs saved: ${state.recordedTrail.length}`,
      `Recorded at: ${new Date().toLocaleString()}`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleShare = async () => {
    const text = buildSOSSummary();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Lighthouse Emergency Location', text });
        return;
      } catch {
        // Fallback to copy if share cancelled
      }
    }
    onCopyText(text, 'Emergency summary');
  };

  const handleDecodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = hashInput.trim();
    if (!trimmed) {
      setDecodeError('Enter a 10-character Morton hash to decode.');
      setSubmittedHash('');
      return;
    }
    if (!isValidMortonHash(trimmed)) {
      setDecodeError('Invalid code. Use 10 Crockford characters (e.g. C9M4R-7P2WK).');
      setSubmittedHash('');
      return;
    }
    setDecodeError(null);
    setSubmittedHash(formatMortonHash(trimmed));
  };

  const decoded = submittedHash && isValidMortonHash(submittedHash)
    ? decodeMortonHash(submittedHash)
    : null;
  const decodedDist =
    decoded && currentPos
      ? haversineMeters(currentPos.lat, currentPos.lon, decoded.lat, decoded.lon)
      : null;
  const decodedBearing =
    decoded && currentPos
      ? calculateBearing(currentPos.lat, currentPos.lon, decoded.lat, decoded.lon)
      : null;
  const cellRes = decoded ? getCellResolutionMeters(decoded.lat) : null;

  return (
    <div className="space-y-4" data-testid="emergency-panel">
      {/* Dual radio-ready cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Current Position Card */}
        <section className="flex flex-col rounded-2xl border border-[#DDD9CE] bg-white p-5 dark:border-[#293338] dark:bg-[#151B1E]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#B91C1C] dark:text-[#F87171]">
                Current Location
              </h2>
              <p className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">
                Read aloud character-by-character if injured or lost
              </p>
            </div>
            {currentHash && (
              <button
                type="button"
                onClick={() => onCopyText(currentHash, 'Current code')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 text-xs font-semibold text-[#111618] hover:border-[#111618] whitespace-nowrap dark:border-[#293338] dark:text-[#F1F3F2]"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy
              </button>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-[#F5F4F0] p-3.5 dark:bg-[#0D1113]">
            <div className="font-mono text-2xl font-bold tracking-wider text-[#111618] tabular-nums sm:text-3xl dark:text-[#F1F3F2]">
              {currentHash ?? '— — — — —'}
            </div>
            <div className="mt-1.5 text-xs text-[#4D575C] tabular-nums sm:text-sm dark:text-[#9BA6AB]">
              {currentPos
                ? `${formatCoordinates(currentPos.lat, currentPos.lon, 6)} · ±${
                    formatDistance(currentPos.accuracy, unit).combined
                  }`
                : 'No GPS fix recorded yet'}
            </div>
          </div>

          {currentHash && (
            <div className="mt-3">
              <div className="text-xs font-medium text-[#4D575C] dark:text-[#9BA6AB]">
                NATO radio spelling
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-center sm:grid-cols-5">
                {hashToPhonetic(currentHash).map((word, idx) => (
                  <div
                    key={`${word}-${idx}`}
                    className="rounded-lg bg-[#F5F4F0] px-1.5 py-1 text-xs font-medium text-[#111618] dark:bg-[#1D2529] dark:text-[#F1F3F2]"
                  >
                    {word}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Parked / Trailhead Card */}
        <section className="flex flex-col rounded-2xl border border-[#DDD9CE] bg-white p-5 dark:border-[#293338] dark:bg-[#151B1E]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#1B5E42] dark:text-[#34D399]">
                Parked / Trailhead Start
              </h2>
              <p className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">
                Where your vehicle or hike started (breadcrumb #1)
              </p>
            </div>
            {startWp && (
              <button
                type="button"
                onClick={() => onCopyText(startWp.hash, 'Start code')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 text-xs font-semibold text-[#111618] hover:border-[#111618] whitespace-nowrap dark:border-[#293338] dark:text-[#F1F3F2]"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy
              </button>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-[#F5F4F0] p-3.5 dark:bg-[#0D1113]">
            <div className="font-mono text-2xl font-bold tracking-wider text-[#111618] tabular-nums sm:text-3xl dark:text-[#F1F3F2]">
              {startWp ? startWp.hash : '— — — — —'}
            </div>
            <div className="mt-1.5 text-xs text-[#4D575C] tabular-nums sm:text-sm dark:text-[#9BA6AB]">
              {startWp ? (
                <>
                  {formatCoordinates(startWp.lat, startWp.lon, 6)}
                  {directBackMeters !== null && directBackBearing !== null && (
                    <>
                      {' · '}
                      {formatDistance(directBackMeters, unit).combined}{' '}
                      {degreesToCardinalFull(directBackBearing)} from you
                    </>
                  )}
                </>
              ) : (
                'Start a walk to lock your vehicle or trailhead location'
              )}
            </div>
          </div>

          {startWp && (
            <div className="mt-3">
              <div className="text-xs font-medium text-[#4D575C] dark:text-[#9BA6AB]">
                NATO radio spelling
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-center sm:grid-cols-5">
                {hashToPhonetic(startWp.hash).map((word, idx) => (
                  <div
                    key={`${word}-${idx}`}
                    className="rounded-lg bg-[#F5F4F0] px-1.5 py-1 text-xs font-medium text-[#111618] dark:bg-[#1D2529] dark:text-[#F1F3F2]"
                  >
                    {word}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Dispatch summary copy/share bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DDD9CE] bg-white p-4 dark:border-[#293338] dark:bg-[#151B1E]">
        <div>
          <h3 className="font-display text-xl font-bold tracking-tight text-[#111618] dark:text-[#F1F3F2]">
            Send Both Codes Together
          </h3>
          <p className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">
            Copies your current Morton hash, parked hash, exact GPS coordinates, and timestamp in one message.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onCopyText(buildSOSSummary(), 'Emergency summary')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B91C1C] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B] whitespace-nowrap"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy SOS Summary
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DDD9CE] bg-white px-4 py-2.5 text-sm font-semibold text-[#111618] transition-colors hover:border-[#111618] whitespace-nowrap dark:border-[#293338] dark:bg-[#1D2529] dark:text-[#F1F3F2]"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Share
          </button>
        </div>
      </div>

      {/* Offline Morton Hash Decoder */}
      <section className="rounded-2xl border border-[#DDD9CE] bg-white p-5 dark:border-[#293338] dark:bg-[#151B1E]">
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#111618] dark:text-[#F1F3F2]">
          Offline Hash Decoder
        </h2>
        <p className="mt-0.5 text-xs text-[#4D575C] dark:text-[#9BA6AB]">
          Decode any 10-character Morton-order code to latitude/longitude with zero internet connection. Tolerates spaces, hyphens, and lowercase input.
        </p>

        <form onSubmit={handleDecodeSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="morton-hash-input" className="sr-only">
            Morton-order hash code
          </label>
          <input
            id="morton-hash-input"
            type="text"
            value={hashInput}
            onChange={(e) => {
              setHashInput(e.target.value);
              if (decodeError) setDecodeError(null);
            }}
            placeholder="e.g. C9M4R-7P2WK"
            className="min-h-[46px] flex-1 rounded-xl border border-[#DDD9CE] bg-[#F5F4F0] px-4 font-mono text-base font-semibold uppercase tracking-wider text-[#111618] placeholder:text-[#8A9499] focus:border-[#D9480F] focus:outline-none dark:border-[#293338] dark:bg-[#0D1113] dark:text-[#F1F3F2]"
          />
          <button
            type="submit"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#111618] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#2B3337] whitespace-nowrap dark:bg-[#F1F3F2] dark:text-[#0D1113]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Decode Location
          </button>
        </form>

        {decodeError && (
          <p
            role="alert"
            data-testid="decode-error"
            className="mt-3 rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B] dark:bg-[#2D1414] dark:text-[#FCA5A5]"
          >
            {decodeError}
          </p>
        )}

        {decoded && (
          <div
            data-testid="decode-result"
            className="mt-4 grid grid-cols-1 gap-4 rounded-xl bg-[#F5F4F0] p-4 sm:grid-cols-3 dark:bg-[#0D1113]"
          >
            <div>
              <div className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">Decoded coordinates</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#111618] tabular-nums dark:text-[#F1F3F2]">
                {formatCoordinates(decoded.lat, decoded.lon, 6)}
              </div>
              <div className="mt-0.5 text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
                {decoded.lat.toFixed(6)}, {decoded.lon.toFixed(6)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">From your position</div>
              <div className="mt-1 font-display text-xl font-bold text-[#111618] tabular-nums dark:text-[#F1F3F2]">
                {decodedDist !== null && decodedBearing !== null
                  ? `${formatDistance(decodedDist, unit).combined} ${degreesToCardinalFull(
                      decodedBearing
                    )}`
                  : 'Lock GPS to measure'}
              </div>
              {decodedBearing !== null && (
                <div className="mt-0.5 text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
                  Bearing {Math.round(decodedBearing)}° true
                </div>
              )}
            </div>
            <div>
              <div className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">Z-order precision</div>
              <div className="mt-1 font-display text-xl font-bold text-[#111618] tabular-nums dark:text-[#F1F3F2]">
                {cellRes ? `${cellRes.latMeters} m × ${cellRes.lonMeters} m` : '—'}
              </div>
              <div className="mt-0.5 text-xs text-[#4D575C] dark:text-[#9BA6AB]">
                50-bit Crockford Base32
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
