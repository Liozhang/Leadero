/**
 * GlobeSpinner — A monochrome rotating globe loading indicator.
 * Features real continent outlines, orthographic projection with
 * axial rotation (requestAnimationFrame), and an orbital ring.
 * Pure SVG + CSS, XUL-safe (React JSX).
 */

import React, { useRef, useEffect } from 'react';
import { CONTINENTS } from '../../data/continents';

interface GlobeSpinnerProps {
  size?: number;
  className?: string;
}

const STYLE_ID = 'globe-spinner-style';

function injectStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes leadero-orbit-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes leadero-orbit-spin-reverse {
      from { transform: rotate(360deg); }
      to { transform: rotate(0deg); }
    }
    @keyframes leadero-breathe {
      0%, 100% { transform: scale(0.995); }
      50% { transform: scale(1.005); }
    }
  `;
  // XUL-safe: document.head is null in XUL documents
  (document.head || document.documentElement).appendChild(style);
}

/** Orthographic projection: lon/lat → unit circle x/y + front-hemisphere visibility + cosC. */
function project(
  lon: number, lat: number, rot: number
): { x: number; y: number; vis: boolean; cosC: number } {
  const lr = (lon * Math.PI) / 180;
  const pr = (lat * Math.PI) / 180;
  const r0 = (rot * Math.PI) / 180;
  const cosC = Math.cos(pr) * Math.cos(lr - r0);
  return {
    x: Math.cos(pr) * Math.sin(lr - r0),
    y: -Math.sin(pr),
    vis: cosC > 0,
    cosC,
  };
}

/** Build SVG path for all continent polygons (no front/back splitting).
 *  All points are projected and connected; clipPath + radial mask handle
 *  the visual boundary smoothly without per-frame shape jumps. */
function buildContinentPath(
  cx: number, cy: number, r: number, rot: number
): string {
  let d = '';
  for (const poly of CONTINENTS) {
    if (poly.length < 3) continue;
    for (let i = 0; i < poly.length; i++) {
      const p = project(poly[i][0], poly[i][1], rot);
      d += (i === 0 ? 'M' : 'L') + (cx + p.x * r).toFixed(1) + ',' + (cy + p.y * r).toFixed(1);
    }
    d += 'Z';
  }
  return d;
}

/** Interpolate between two points to find where cosC crosses zero (the limb).
 *  Handles antimeridian wrapping (|lonB - lonA| > 180). */
function interpolateToLimb(
  lonA: number, latA: number, cosA: number,
  lonB: number, latB: number, cosB: number,
  rot: number
) {
  const t = cosA / (cosA - cosB);
  let dlon = lonB - lonA;
  if (dlon > 180) dlon -= 360;
  if (dlon < -180) dlon += 360;
  return project(lonA + t * dlon, latA + t * (latB - latA), rot);
}

/** Build SVG arc along globe circle from (x1,y1) to (x2,y2).
 *  Chooses the shorter arc direction. */
function limbArc(cx: number, cy: number, r: number, x1: number, y1: number, x2: number, y2: number): string {
  // Cross product to determine arc direction (shorter path around circle)
  const cross = (x1 - cx) * (y2 - cy) - (y1 - cy) * (x2 - cx);
  const sweep = cross > 0 ? 1 : 0;
  // Dot product to determine if arc > 180°
  const dot = (x1 - cx) * (x2 - cx) + (y1 - cy) * (y2 - cy);
  const largeArc = dot < 0 ? 1 : 0;
  return `A${r} ${r} 0 ${largeArc} ${sweep} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

/** Build SVG path for front-hemisphere continents only.
 *  Visibility-gated subpaths with limb interpolation + arc closure along globe edge.
 *
 *  Handles two edge cases that previously caused artifacts around North America:
 *  1. When a polygon's first vertex is visible (no limb interpolation for entry),
 *     the closing edge from the last vertex back to the first must be checked
 *     for a limb crossing to provide a proper arc instead of a straight Z.
 *  2. When the polygon wraps around (last subpath open, first vertex visible),
 *     the last and first subpaths are actually one continuous visible segment
 *     and must be merged so a single arc closes the combined path. */
function buildFrontContinentPath(
  cx: number, cy: number, r: number, rot: number
): string {
  let d = '';
  for (const poly of CONTINENTS) {
    if (poly.length < 3) continue;

    // Pass 1: classify each vertex as visible/invisible
    const projs = poly.map(([lon, lat]) => project(lon, lat, rot));

    // Pass 2: collect visible segments as index ranges
    // Each segment is [startIdx, endIdx] (inclusive) of consecutive visible vertices
    const segments: [number, number][] = [];
    let segStart = -1;
    for (let i = 0; i < projs.length; i++) {
      if (projs[i].vis) {
        if (segStart < 0) segStart = i;
      } else {
        if (segStart >= 0) {
          segments.push([segStart, i - 1]);
          segStart = -1;
        }
      }
    }
    if (segStart >= 0) segments.push([segStart, projs.length - 1]);

    if (segments.length === 0) continue;

    // Fully-visible polygon: no limb crossings, draw as a simple closed path
    if (segments.length === 1 && segments[0][0] === 0 && segments[0][1] === projs.length - 1) {
      let sub = '';
      for (let i = 0; i < poly.length; i++) {
        sub += (i === 0 ? 'M' : 'L') + (cx + projs[i].x * r).toFixed(1) + ',' + (cy + projs[i].y * r).toFixed(1);
      }
      d += sub + 'Z';
      continue;
    }

    // Pass 3: merge wrap-around (last segment touches end, first segment starts at 0)
    // This handles the case where the polygon's closing edge (last→first) doesn't
    // cross the limb, so the last and first visible segments are one continuous run.
    let merged = false;
    if (
      segments.length >= 2 &&
      segments[0][0] === 0 &&
      segments[segments.length - 1][1] === projs.length - 1 &&
      projs[0].vis === projs[projs.length - 1].vis
    ) {
      // Merge last segment into first: last[0]..last[1] → 0..first[1]
      const last = segments.pop()!;
      segments[0] = [last[0], segments[0][1]];
      merged = true;
    }

    // Pass 4: for each merged segment, build the subpath with limb arcs
    for (const [sStart, sEnd] of segments) {
      let sub = '';
      let limbEntryX = 0, limbEntryY = 0;

      // Build the visible-point path for each index in the segment
      // (wrapping around for merged segments)
      const segLen = merged
        ? (sEnd - sStart + 1 + projs.length)
        : (sEnd - sStart + 1);

      for (let step = 0; step < segLen; step++) {
        const i = (sStart + step) % projs.length;
        const px = cx + projs[i].x * r;
        const py = cy + projs[i].y * r;

        if (step === 0) {
          // First point of segment — interpolate limb entry from preceding invisible point
          const prevI = (i - 1 + projs.length) % projs.length;
          const bp = interpolateToLimb(
            poly[prevI][0], poly[prevI][1], projs[prevI].cosC,
            poly[i][0], poly[i][1], projs[i].cosC, rot
          );
          limbEntryX = cx + bp.x * r;
          limbEntryY = cy + bp.y * r;
          sub = 'M' + limbEntryX.toFixed(1) + ',' + limbEntryY.toFixed(1);
        }
        sub += 'L' + px.toFixed(1) + ',' + py.toFixed(1);
      }

      // Close: interpolate limb exit from last visible point, then arc to entry
      const lastVisI = sEnd % projs.length;
      const nextI = (lastVisI + 1) % projs.length;
      const bp = interpolateToLimb(
        poly[lastVisI][0], poly[lastVisI][1], projs[lastVisI].cosC,
        poly[nextI][0], poly[nextI][1], projs[nextI].cosC, rot
      );
      const exitX = cx + bp.x * r;
      const exitY = cy + bp.y * r;
      sub += 'L' + exitX.toFixed(1) + ',' + exitY.toFixed(1);
      sub += limbArc(cx, cy, r, exitX, exitY, limbEntryX, limbEntryY);
      d += sub + 'Z';
    }
  }
  return d;
}

/** Build SVG path for longitude lines (meridians) visible on the front hemisphere. */
function buildLongitudePath(
  cx: number, cy: number, r: number, rot: number
): string {
  let d = '';
  for (let lon = -180; lon < 180; lon += 30) {
    let moved = false;
    for (let lat = -90; lat <= 90; lat += 3) {
      const p = project(lon, lat, rot);
      if (p.vis) {
        d += (moved ? 'L' : 'M') + (cx + p.x * r).toFixed(1) + ',' + (cy + p.y * r).toFixed(1);
        moved = true;
      } else {
        moved = false;
      }
    }
  }
  return d;
}

export const GlobeSpinner: React.FC<GlobeSpinnerProps> = ({
  size = 200,
  className = '',
}) => {
  const pathRef = useRef<SVGPathElement>(null);
  const frontPathRef = useRef<SVGPathElement>(null);
  const lonPathRef = useRef<SVGPathElement>(null);
  const frameRef = useRef<number>(0);
  const rotRef = useRef(0);

  useEffect(() => {
    injectStyles();

    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.35;

    function draw() {
      const continents = buildContinentPath(cx, cy, r, rotRef.current);
      const front = buildFrontContinentPath(cx, cy, r, rotRef.current);
      const lon = buildLongitudePath(cx, cy, r, rotRef.current);
      const el = pathRef.current;
      if (el) el.setAttribute('d', continents);
      const fel = frontPathRef.current;
      if (fel) fel.setAttribute('d', front);
      const lel = lonPathRef.current;
      if (lel) lel.setAttribute('d', lon);
      rotRef.current += 0.3;
      if (rotRef.current > 360) rotRef.current -= 360;
      frameRef.current = requestAnimationFrame(draw);
    }

    draw();
    return () => cancelAnimationFrame(frameRef.current);
  }, [size]);

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.35;
  const stroke = '#888888';

  // Orbit rings — multi-segment circles in the page plane
  const orbitConfigs = [
    { r: r * 1.2, segDeg: 75, gapDeg: 45, speed: 6, opacity: 0.25, sw: 1.2, anim: 'leadero-orbit-spin' },
    { r: r * 1.1, segDeg: 50, gapDeg: 40, speed: 9, opacity: 0.15, sw: 0.8, anim: 'leadero-orbit-spin-reverse' },
  ].map(o => {
    const C = 2 * Math.PI * o.r;
    const segLen = C * o.segDeg / 360;
    const gapLen = C * o.gapDeg / 360;
    return { ...o, dash: `${segLen.toFixed(0)} ${gapLen.toFixed(0)}` };
  });

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
      }}
      aria-busy="true"
      aria-label="Loading"
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          {/* Clip to globe circle */}
          <clipPath id="globe-clip">
            <circle cx={cx} cy={cy} r={r} />
          </clipPath>
          {/* Radial gradient mask: opaque center → transparent edge.
              Simulates sphere curvature and suppresses back-side artifacts. */}
          <radialGradient id="globe-edge-fade">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="65%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="#333333" stopOpacity="1" />
          </radialGradient>
          <mask id="globe-mask">
            <circle cx={cx} cy={cy} r={r} fill="url(#globe-edge-fade)" />
          </mask>
          {/* Gentler gradient for front layer: opaque until 80%, then soft fade */}
          <radialGradient id="globe-front-fade">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="80%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="#555555" stopOpacity="1" />
          </radialGradient>
          <mask id="globe-front-mask">
            <circle cx={cx} cy={cy} r={r} fill="url(#globe-front-fade)" />
          </mask>
        </defs>

        {/* Orbit rings */}
        {orbitConfigs.map((orbit, i) => (
          <g key={i} style={{
            animation: `${orbit.anim} ${orbit.speed}s linear infinite`,
            transformOrigin: `${cx}px ${cy}px`,
          }}>
            <circle
              cx={cx} cy={cy}
              r={orbit.r}
              fill="none" stroke={stroke}
              strokeWidth={orbit.sw}
              strokeDasharray={orbit.dash}
              strokeLinecap="round"
              opacity={orbit.opacity}
            />
          </g>
        ))}

        {/* Globe group — 23.5° axial tilt */}
        <g style={{
          transform: 'rotate(23.5deg)',
          transformOrigin: `${cx}px ${cy}px`,
        }}>
          <g style={{
            animation: 'leadero-breathe 4s ease-in-out infinite',
            transformOrigin: `${cx}px ${cy}px`,
          }}>
            {/* Atmosphere glow */}
            <circle
              cx={cx} cy={cy}
              r={r * 1.08}
              fill={stroke} opacity={0.04}
            />

            {/* Globe sphere */}
            <circle cx={cx} cy={cy} r={r} fill="var(--material-sidepane, #ffffff)" stroke={stroke} strokeWidth={1} />

            {/* Latitude grid lines (±30°, ±60°) */}
            {[30, -30, 60, -60].map((lat) => {
              const phi = (lat * Math.PI) / 180;
              const ry = r * Math.cos(phi);
              const yo = -r * Math.sin(phi);
              return (
                <ellipse
                  key={`lat-${lat}`}
                  cx={cx} cy={cy + yo}
                  rx={ry * 0.92} ry={ry * 0.25}
                  fill="none" stroke={stroke}
                  strokeWidth={0.4} opacity={0.2}
                />
              );
            })}

            {/* Equator */}
            <ellipse
              cx={cx} cy={cy}
              rx={r} ry={r * 0.08}
              fill="none" stroke={stroke}
              strokeWidth={0.5} opacity={0.3}
            />

            {/* Longitude lines (dynamic, rotate with globe) */}
            <path
              ref={lonPathRef}
              fill="none" stroke={stroke}
              strokeWidth={0.4} opacity={0.2}
            />

            {/* Back-side hint — all polygons, low opacity, gradient mask for depth cue */}
            <path
              ref={pathRef}
              fill={stroke}
              opacity={0.15}
              clipPath="url(#globe-clip)"
              mask="url(#globe-mask)"
            />
            {/* Front-side detail — front-only polygons, higher opacity, soft edge mask */}
            <path
              ref={frontPathRef}
              fill={stroke}
              opacity={0.7}
              clipPath="url(#globe-clip)"
              mask="url(#globe-front-mask)"
            />

            {/* Specular highlight */}
            <circle
              cx={cx - r * 0.25} cy={cy - r * 0.25}
              r={r * 0.15} fill="white" opacity={0.15}
            />
          </g>
        </g>
      </svg>
    </div>
  );
};

export default GlobeSpinner;
