import React, { useEffect, useRef } from 'react';
import { formatDistance, haversineMeters, type DistanceUnit } from '../lib/geo';
import type { TrackerState } from '../lib/breadcrumbTracker';

interface TrailMapCanvasProps {
  state: TrackerState;
  unit: DistanceUnit;
  darkMode: boolean;
  tall?: boolean;
}

export const TrailMapCanvas: React.FC<TrailMapCanvasProps> = ({
  state,
  unit,
  darkMode,
  tall = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { recordedTrail, waypoints, currentPosition, guidance, isRetracing, currentHeading } =
    state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, rect.width);
    const height = Math.max(220, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Palette tokens
    const bg = darkMode ? '#0D1113' : '#F5F4F0';
    const grid = darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(17,22,24,0.07)';
    const gridText = darkMode ? '#6B777D' : '#7A8387';
    const completedStroke = darkMode ? '#4B5860' : '#A8A396';
    const activeStroke = '#D9480F';
    const startColor = darkMode ? '#34D399' : '#1B5E42';
    const hikerColor = darkMode ? '#F1F3F2' : '#111618';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle topographic grid
    const gridStep = 40;
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let x = gridStep; x < width; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = gridStep; y < height; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Subtle contour rings for outdoor topo feel
    ctx.strokeStyle = darkMode ? 'rgba(255,255,255,0.035)' : 'rgba(27,94,66,0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.ellipse(width * 0.52, height * 0.48, i * 48, i * 31, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }

    // North badge in top right
    ctx.fillStyle = gridText;
    ctx.font = '600 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', width - 20, 22);
    ctx.beginPath();
    ctx.moveTo(width - 20, 26);
    ctx.lineTo(width - 24, 34);
    ctx.lineTo(width - 16, 34);
    ctx.closePath();
    ctx.fillStyle = activeStroke;
    ctx.fill();

    if (recordedTrail.length === 0 && !currentPosition) {
      ctx.fillStyle = gridText;
      ctx.font = '500 13px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No breadcrumbs plotted yet', width / 2, height / 2 - 6);
      ctx.font = '400 12px "DM Sans", sans-serif';
      ctx.fillText('Trail renders locally offline as you walk', width / 2, height / 2 + 14);
      return;
    }

    // Convert lat/lon to local ENU meters relative to trailhead
    const origin = recordedTrail[0] ?? {
      lat: currentPosition!.lat,
      lon: currentPosition!.lon,
    };
    const cosLat = Math.cos((origin.lat * Math.PI) / 180);
    const toLocal = (lat: number, lon: number) => ({
      x: (lon - origin.lon) * 111320 * cosLat,
      y: -(lat - origin.lat) * 111320, // canvas Y points south
    });

    const pointsLocal = recordedTrail.map((wp) => toLocal(wp.lat, wp.lon));
    if (currentPosition) {
      pointsLocal.push(toLocal(currentPosition.lat, currentPosition.lon));
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pointsLocal) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const spanX = Math.max(40, maxX - minX);
    const spanY = Math.max(40, maxY - minY);
    const pad = 42;
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const project = (lat: number, lon: number) => {
      const local = toLocal(lat, lon);
      return {
        x: width / 2 + (local.x - midX) * scale,
        y: height / 2 + (local.y - midY) * scale,
      };
    };

    const trailScreen = recordedTrail.map((wp) => project(wp.lat, wp.lon));

    // Draw full recorded path (muted once passed during retrace)
    if (trailScreen.length > 1) {
      ctx.beginPath();
      ctx.moveTo(trailScreen[0].x, trailScreen[0].y);
      for (let i = 1; i < trailScreen.length; i += 1) {
        ctx.lineTo(trailScreen[i].x, trailScreen[i].y);
      }
      ctx.strokeStyle = isRetracing ? completedStroke : activeStroke;
      ctx.lineWidth = isRetracing ? 2.5 : 3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Highlight remaining breadcrumbs back to start in Rescue Orange during retrace
    if (isRetracing && waypoints.length > 1) {
      ctx.beginPath();
      const first = project(waypoints[0].lat, waypoints[0].lon);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < waypoints.length; i += 1) {
        const pt = project(waypoints[i].lat, waypoints[i].lon);
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = activeStroke;
      ctx.lineWidth = 3.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Direct vector line from hiker to current target breadcrumb during retrace
    if (isRetracing && guidance && currentPosition && !guidance.arrivedAtStart) {
      const curPt = project(currentPosition.lat, currentPosition.lon);
      const tgtPt = project(guidance.targetLat, guidance.targetLon);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = activeStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(curPt.x, curPt.y);
      ctx.lineTo(tgtPt.x, tgtPt.y);
      ctx.stroke();
      ctx.restore();
    }

    // Draw breadcrumbs
    const remainingSet = new Set(waypoints.map((w) => w.hash));
    recordedTrail.forEach((wp, idx) => {
      const pt = trailScreen[idx];
      const isStart = idx === 0;
      const isActiveTarget =
        isRetracing && guidance && guidance.targetHash === wp.hash && !guidance.arrivedAtStart;
      const isRemaining = remainingSet.has(wp.hash);

      if (isStart) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
        ctx.fillStyle = startColor;
        ctx.fill();
        ctx.fillStyle = darkMode ? '#0D1113' : '#FFFFFF';
        ctx.font = '700 11px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('S', pt.x, pt.y + 0.5);
        return;
      }

      if (isActiveTarget) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(217, 72, 15, 0.22)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isActiveTarget ? 5.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isRetracing
        ? isRemaining
          ? activeStroke
          : completedStroke
        : activeStroke;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = bg;
      ctx.stroke();
    });

    // Draw hiker directional chevron at current position
    if (currentPosition) {
      const hp = project(currentPosition.lat, currentPosition.lon);
      ctx.save();
      ctx.translate(hp.x, hp.y);
      ctx.rotate((currentHeading * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(7, 8);
      ctx.lineTo(0, 4);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fillStyle = hikerColor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = bg;
      ctx.stroke();
      ctx.restore();
    }

    // Dynamic scale bar bottom left
    const desiredPx = 70;
    const rawMeters = desiredPx / scale;
    const niceChoices = [5, 10, 20, 25, 50, 100, 200, 500, 1000];
    const barMeters =
      niceChoices.find((m) => m >= rawMeters * 0.7) ?? Math.round(rawMeters);
    const barPx = Math.min(width * 0.42, barMeters * scale);

    ctx.strokeStyle = gridText;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, height - 16);
    ctx.lineTo(14 + barPx, height - 16);
    ctx.moveTo(14, height - 20);
    ctx.lineTo(14, height - 16);
    ctx.moveTo(14 + barPx, height - 20);
    ctx.lineTo(14 + barPx, height - 16);
    ctx.stroke();

    ctx.fillStyle = gridText;
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(formatDistance(barMeters, unit).combined, 14, height - 22);
  }, [recordedTrail, waypoints, currentPosition, guidance, isRetracing, currentHeading, unit, darkMode]);

  const spanFromStart =
    recordedTrail.length > 1
      ? haversineMeters(
          recordedTrail[0].lat,
          recordedTrail[0].lon,
          recordedTrail[recordedTrail.length - 1].lat,
          recordedTrail[recordedTrail.length - 1].lon
        )
      : 0;

  return (
    <section
      aria-label="Offline breadcrumb trail map"
      className="flex flex-col rounded-2xl border border-[#DDD9CE] bg-white p-5 dark:border-[#293338] dark:bg-[#151B1E]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#111618] dark:text-[#F1F3F2]">
            Offline Trail Plot
          </h2>
          <p className="text-xs text-[#4D575C] tabular-nums dark:text-[#9BA6AB]">
            Vector breadcrumb path · Zero map tiles required
            {spanFromStart > 0 ? ` · ${formatDistance(spanFromStart, unit).combined} span` : ''}
          </p>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[#ECEAE3] dark:border-[#222B30]">
        <canvas
          ref={canvasRef}
          data-testid="trail-map-canvas"
          className={`block w-full ${tall ? 'h-[360px] sm:h-[420px]' : 'h-[210px] sm:h-[220px]'}`}
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4D575C] dark:text-[#9BA6AB]">
        <span>
          <strong className="font-semibold text-[#1B5E42] dark:text-[#34D399]">S</strong>{' '}
          Trailhead / Parked
        </span>
        <span>
          <strong className="font-semibold text-[#D9480F]">●</strong>{' '}
          {guidance?.arrivedAtStart
            ? 'Reached'
            : isRetracing
              ? 'Remaining step'
              : 'Breadcrumb'}
        </span>
        <span>
          <strong className="font-semibold text-[#111618] dark:text-[#F1F3F2]">▲</strong>{' '}
          Heading
        </span>
      </div>
    </section>
  );
};
