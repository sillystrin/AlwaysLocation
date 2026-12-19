import React, { useState } from 'react';
import { Copy, Search, Trash2 } from 'lucide-react';
import type { TrackerState } from '../lib/breadcrumbTracker';
import {
  formatCoordinates,
  formatDistance,
  haversineMeters,
  type DistanceUnit,
} from '../lib/geo';

interface BreadcrumbLogProps {
  state: TrackerState;
  unit: DistanceUnit;
  onCopyHash: (hash: string, label: string) => void;
  onInspectHash: (hash: string) => void;
  onClearTrail: () => void;
  onStartPracticeWalk: () => void;
}

export const BreadcrumbLog: React.FC<BreadcrumbLogProps> = ({
  state,
  unit,
  onCopyHash,
  onInspectHash,
  onClearTrail,
  onStartPracticeWalk,
}) => {
  const [order, setOrder] = useState<'reverse' | 'forward'>('reverse');
  const [confirmClear, setConfirmClear] = useState(false);

  const { recordedTrail, waypoints, guidance, isRetracing } = state;
  const remainingHashes = new Set(waypoints.map((w) => w.hash));

  const entries = recordedTrail.map((wp, idx) => {
    const prev = idx > 0 ? recordedTrail[idx - 1] : null;
    const legMeters = prev ? haversineMeters(prev.lat, prev.lon, wp.lat, wp.lon) : 0;
    const fromStartMeters =
      idx > 0
        ? haversineMeters(recordedTrail[0].lat, recordedTrail[0].lon, wp.lat, wp.lon)
        : 0;
    return { wp, idx, legMeters, fromStartMeters };
  });

  const sortedEntries = order === 'reverse' ? [...entries].reverse() : entries;

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <section
      aria-label="Recorded breadcrumb log"
      data-testid="breadcrumb-log"
      className="rounded-2xl border border-[#DDD9CE] bg-white p-5 sm:p-6 dark:border-[#293338] dark:bg-[#151B1E]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ECEAE3] pb-4 dark:border-[#222B30]">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#111618] dark:text-[#F1F3F2]">
            Recorded Breadcrumbs
          </h2>
          <p className="mt-0.5 text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
            {recordedTrail.length === 0
              ? 'Stored locally in browser memory for zero-signal access'
              : `${recordedTrail.length} Morton-order waypoints saved offline · ${formatDistance(
                  state.totalWalkedMeters,
                  unit
                ).combined} total path`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {recordedTrail.length > 0 && (
            <div
              className="inline-flex items-center rounded-lg bg-[#ECEAE3] p-1 dark:bg-[#1D2529]"
              role="group"
              aria-label="Sort breadcrumb order"
            >
              <button
                type="button"
                onClick={() => setOrder('reverse')}
                className={`min-h-[32px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  order === 'reverse'
                    ? 'bg-white text-[#111618] shadow-xs dark:bg-[#0D1113] dark:text-[#F1F3F2]'
                    : 'text-[#4D575C] hover:text-[#111618] dark:text-[#9BA6AB] dark:hover:text-[#F1F3F2]'
                }`}
              >
                Retrace order
              </button>
              <button
                type="button"
                onClick={() => setOrder('forward')}
                className={`min-h-[32px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  order === 'forward'
                    ? 'bg-white text-[#111618] shadow-xs dark:bg-[#0D1113] dark:text-[#F1F3F2]'
                    : 'text-[#4D575C] hover:text-[#111618] dark:text-[#9BA6AB] dark:hover:text-[#F1F3F2]'
                }`}
              >
                Start to now
              </button>
            </div>
          )}

          {recordedTrail.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 text-xs font-medium text-[#4D575C] transition-colors hover:border-[#B91C1C] hover:text-[#B91C1C] whitespace-nowrap dark:border-[#293338] dark:text-[#9BA6AB]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          )}

          {confirmClear && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearTrail();
                  setConfirmClear(false);
                }}
                className="min-h-[36px] rounded-lg bg-[#B91C1C] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] whitespace-nowrap"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[36px] rounded-lg border border-[#DDD9CE] px-3 text-xs font-medium text-[#4D575C] whitespace-nowrap dark:border-[#293338] dark:text-[#9BA6AB]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {recordedTrail.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm font-medium text-[#111618] dark:text-[#F1F3F2]">
            No hike recorded yet
          </p>
          <p className="mt-1 text-xs text-[#4D575C] dark:text-[#9BA6AB]">
            Tap Start Walk outdoors, or launch a Practice Walk to preview automatic 20-step breadcrumb drops.
          </p>
          <button
            type="button"
            onClick={onStartPracticeWalk}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#111618] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2B3337] dark:bg-[#F1F3F2] dark:text-[#0D1113]"
          >
            Start Practice Walk
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[#ECEAE3] dark:divide-[#222B30]">
          {sortedEntries.map(({ wp, idx, legMeters, fromStartMeters }) => {
            const isStart = idx === 0;
            const isTarget =
              isRetracing && guidance && guidance.targetHash === wp.hash && !guidance.arrivedAtStart;
            const isPassed = isRetracing && !remainingHashes.has(wp.hash);

            const statusLabel = isTarget
              ? 'Next target'
              : isStart
                ? 'Start / Parked'
                : isPassed
                  ? 'Reached'
                  : wp.label || `Step #${idx + 1}`;

            return (
              <li
                key={`${wp.hash}-${idx}`}
                className={`flex flex-wrap items-center justify-between gap-3 py-3.5 transition-colors ${
                  isPassed ? 'opacity-55' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono text-sm font-bold tracking-wide text-[#111618] tabular-nums dark:text-[#F1F3F2]">
                      {wp.hash}
                    </span>
                    <span aria-hidden="true" className="text-[#B5B0A4] dark:text-[#47545B]">
                      ·
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        isTarget
                          ? 'text-[#D9480F]'
                          : isStart
                            ? 'text-[#1B5E42] dark:text-[#34D399]'
                            : 'text-[#4D575C] dark:text-[#9BA6AB]'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
                    <span>{formatCoordinates(wp.lat, wp.lon)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTime(wp.timestamp)}</span>
                    {!isStart && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>+{formatDistance(legMeters, unit).combined} leg</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDistance(fromStartMeters, unit).combined} from start</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onInspectHash(wp.hash)}
                    aria-label={`Decode waypoint ${wp.hash}`}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#DDD9CE] px-2.5 text-xs font-medium text-[#4D575C] transition-colors hover:border-[#111618] hover:text-[#111618] dark:border-[#293338] dark:text-[#9BA6AB] dark:hover:text-[#F1F3F2]"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    Decode
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyHash(wp.hash, `Waypoint #${idx + 1}`)}
                    aria-label={`Copy waypoint code ${wp.hash}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DDD9CE] text-[#4D575C] transition-colors hover:border-[#111618] hover:text-[#111618] dark:border-[#293338] dark:text-[#9BA6AB] dark:hover:text-[#F1F3F2]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
