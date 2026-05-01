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

/** Orthographic projection: lon/lat → unit circle x/y + front-hemisphere visibility. */
function project(
  lon: number, lat: number, rot: number
): { x: number; y: number; vis: boolean } {
  const lr = (lon * Math.PI) / 180;
  const pr = (lat * Math.PI) / 180;
  const r0 = (rot * Math.PI) / 180;
  const cosC = Math.cos(pr) * Math.cos(lr - r0);
  return {
    x: Math.cos(pr) * Math.sin(lr - r0),
    y: -Math.sin(pr),
    vis: cosC > 0,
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

/** Build SVG path for front-hemisphere continents only (visibility-gated subpaths). */
function buildFrontContinentPath(
  cx: number, cy: number, r: number, rot: number
): string {
  let d = '';
  for (const poly of CONTINENTS) {
    if (poly.length < 3) continue;
    let sub = '';
    for (let i = 0; i < poly.length; i++) {
      const p = project(poly[i][0], poly[i][1], rot);
      if (p.vis) {
        sub += (sub ? 'L' : 'M') + (cx + p.x * r).toFixed(1) + ',' + (cy + p.y * r).toFixed(1);
      } else if (sub) {
        d += sub + 'Z';
        sub = '';
      }
    }
    if (sub) d += sub + 'Z';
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
            {/* Front-side detail — front-only polygons, higher opacity */}
            <path
              ref={frontPathRef}
              fill={stroke}
              opacity={0.7}
              clipPath="url(#globe-clip)"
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
