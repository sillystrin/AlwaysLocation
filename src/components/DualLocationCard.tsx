import React from 'react';
import { Copy, ShieldAlert } from 'lucide-react';
import type { TrackerState } from '../lib/breadcrumbTracker';
import { formatCoordinates } from '../lib/geo';

interface DualLocationCardProps {
  state: TrackerState;
  onCopyHash: (hash: string, label: string) => void;
  onOpenEmergency: () => void;
}

export const DualLocationCard: React.FC<DualLocationCardProps> = ({
  state,
  onCopyHash,
  onOpenEmergency,
}) => {
  const startWp = state.recordedTrail[0] ?? null;
  const currentHash = state.currentHash;
  const currentPos = state.currentPosition;

  return (
    <section
      aria-label="Current and parked location codes"
      className="rounded-2xl border border-[#DDD9CE] bg-white p-5 dark:border-[#293338] dark:bg-[#151B1E]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#ECEAE3] pb-3 dark:border-[#222B30]">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#111618] dark:text-[#F1F3F2]">
            Emergency Location Codes
          </h2>
          <p className="text-xs text-[#4D575C] dark:text-[#9BA6AB]">
            Read aloud over phone or radio without cell service
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenEmergency}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-semibold text-[#B91C1C] transition-colors hover:border-[#B91C1C] hover:bg-[#FEF2F2] whitespace-nowrap shrink-0 dark:border-[#3F2323] dark:text-[#F87171] dark:hover:bg-[#2D1414]"
        >
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          SOS Card
        </button>
      </div>

      <div className="mt-4 divide-y divide-[#ECEAE3] dark:divide-[#222B30]">
        {/* Current Location */}
        <div className="flex items-center justify-between gap-3 pb-3.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#4D575C] dark:text-[#9BA6AB]">
              Current position
            </div>
            <div
              data-testid="current-location-hash"
              className="mt-0.5 truncate font-mono text-lg font-bold tracking-wide text-[#111618] tabular-nums dark:text-[#F1F3F2]"
            >
              {currentHash ?? 'Waiting for fix'}
            </div>
            <div className="text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
              {currentPos
                ? formatCoordinates(currentPos.lat, currentPos.lon)
                : 'Start a walk to lock your coordinates'}
            </div>
          </div>
          {currentHash && (
            <button
              type="button"
              onClick={() => onCopyHash(currentHash, 'Current code')}
              aria-label={`Copy current location code ${currentHash}`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#DDD9CE] text-[#4D575C] transition-colors hover:border-[#111618] hover:text-[#111618] shrink-0 dark:border-[#293338] dark:text-[#9BA6AB] dark:hover:border-[#F1F3F2] dark:hover:text-[#F1F3F2]"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Parked / Trailhead */}
        <div className="flex items-center justify-between gap-3 pt-3.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#1B5E42] dark:text-[#34D399]">
              Parked / trailhead start
            </div>
            <div
              data-testid="start-location-hash"
              className="mt-0.5 truncate font-mono text-lg font-bold tracking-wide text-[#111618] tabular-nums dark:text-[#F1F3F2]"
            >
              {startWp ? startWp.hash : 'Not recorded'}
            </div>
            <div className="text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
              {startWp
                ? formatCoordinates(startWp.lat, startWp.lon)
                : 'Automatically locked as breadcrumb #1'}
            </div>
          </div>
          {startWp && (
            <button
              type="button"
              onClick={() => onCopyHash(startWp.hash, 'Start code')}
              aria-label={`Copy start location code ${startWp.hash}`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#DDD9CE] text-[#4D575C] transition-colors hover:border-[#1B5E42] hover:text-[#1B5E42] shrink-0 dark:border-[#293338] dark:text-[#9BA6AB] dark:hover:border-[#34D399] dark:hover:text-[#34D399]"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
