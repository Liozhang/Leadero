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
    @keyframes leadero-orbit-pulse {
      0%, 100% { opacity: 0.3; }
      50% { opacity: 1; }
    }
    @keyframes leadero-breathe {
      0%, 100% { transform: scale(0.995); }
      50% { transform: scale(1.005); }
    }
  `;
  // XUL-safe: document.head is null in XUL documents
  (document.head || document.documentElement).appendChild(style);
}

/** Orthographic projection: lon/lat → unit circle x/y. */
function project(
  lon: number, lat: number, rot: number
): { x: number; y: number; vis: boolean } {
  const lr = (lon * Math.PI) / 180;
  const pr = (lat * Math.PI) / 180;
  const r0 = (rot * Math.PI) / 180;
  const cosC = Math.cos(pr) * Math.cos(lr - r0);
  return {
    vis: cosC > 0,
    x: Math.cos(pr) * Math.sin(lr - r0),
    y: -Math.sin(pr),
  };
}

/** Build SVG paths for front and back hemisphere continent polygons.
 *  Uses binary search for precise boundary interpolation, arc closure
 *  along the hemisphere limb, and wrap-around segment merging. */
function buildContinentPaths(
  cx: number, cy: number, r: number, rot: number
): { front: string; back: string } {
  let front = '';
  let back = '';
  const r0 = (rot * Math.PI) / 180;

  /** Binary search in lon/lat space for the exact point where cosC = 0. */
  function findBoundary(
    lon1: number, lat1: number, lon2: number, lat2: number,
  ): { lon: number; lat: number } {
    const cosC1 = Math.cos((lat1 * Math.PI) / 180) * Math.cos(((lon1 - rot) * Math.PI) / 180);
    let lo = cosC1 > 0 ? 0 : 1;
    let hi = cosC1 > 0 ? 1 : 0;
    for (let k = 0; k < 6; k++) {
      const t = (lo + hi) * 0.5;
      const lon = lon1 + (lon2 - lon1) * t;
      const lat = lat1 + (lat2 - lat1) * t;
      const cosC = Math.cos((lat * Math.PI) / 180) * Math.cos(((lon - rot) * Math.PI) / 180);
      if (cosC > 0) lo = t; else hi = t;
    }
    const t = (lo + hi) * 0.5;
    return { lon: lon1 + (lon2 - lon1) * t, lat: lat1 + (lat2 - lat1) * t };
  }

  /** Arc along the unit circle from 'from' → 'to', passing the side of 'interior'. */
  function limbArc(
    from: { x: number; y: number },
    to: { x: number; y: number },
    interior: { x: number; y: number },
  ): { x: number; y: number }[] {
    const a1 = Math.atan2(from.y, from.x);
    const a2 = Math.atan2(to.y, to.x);
    // Cross product determines which side of the chord the interior is on
    const cross =
      (to.x - from.x) * (interior.y - from.y) -
      (to.y - from.y) * (interior.x - from.x);
    let diff = a2 - a1;
    if (cross > 0) { if (diff > 0) diff -= 2 * Math.PI; }
    else { if (diff < 0) diff += 2 * Math.PI; }
    const pts: { x: number; y: number }[] = [];
    for (let k = 1; k < 10; k++) {
      const a = a1 + diff * (k / 10);
      pts.push({ x: Math.cos(a), y: Math.sin(a) });
    }
    return pts;
  }

  /** Convert a segment to SVG path, optionally closing with a limb arc. */
  function segToPath(
    seg: { x: number; y: number }[],
    arc: boolean,
    ref: { x: number; y: number },
  ): string {
    if (seg.length < 3 && !arc) return '';
    if (seg.length < 2) return '';
    let d = '';
    for (let i = 0; i < seg.length; i++) {
      d += (i === 0 ? 'M' : 'L') + (cx + seg[i].x * r).toFixed(1) + ',' + (cy + seg[i].y * r).toFixed(1);
    }
    if (arc) {
      for (const p of limbArc(seg[seg.length - 1], seg[0], ref)) {
        d += 'L' + (cx + p.x * r).toFixed(1) + ',' + (cy + p.y * r).toFixed(1);
      }
    }
    return d + 'Z';
  }

  for (const poly of CONTINENTS) {
    if (poly.length < 3) continue;
    const projected = poly.map(([lon, lat]) => project(lon, lat, rot));

    // Each segment records: points, visibility, limb endpoints, interior reference
    const segs: {
      pts: { x: number; y: number }[];
      vis: boolean;
      limbStart: boolean;
      limbEnd: boolean;
      ref: { x: number; y: number };
    }[] = [];

    let seg: { x: number; y: number }[] = [{ x: projected[0].x, y: projected[0].y }];
    let segVis = projected[0].vis;
    let limbStart = false;
    let ref: { x: number; y: number } = projected[0];

    for (let i = 1; i < projected.length; i++) {
      const p = projected[i];
      if (p.vis === segVis) {
        seg.push({ x: p.x, y: p.y });
        if (seg.length > 1 && !limbStart) ref = p;
      } else {
        // Boundary crossing — binary search for precise boundary point
        const bp = findBoundary(poly[i - 1][0], poly[i - 1][1], poly[i][0], poly[i][1]);
        const bpProj = project(bp.lon, bp.lat, rot);
        const bpt = { x: bpProj.x, y: bpProj.y };

        seg.push(bpt);
        segs.push({ pts: seg, vis: segVis, limbStart, limbEnd: true, ref });

        seg = [bpt, { x: p.x, y: p.y }];
        segVis = p.vis;
        limbStart = true;
        ref = { x: p.x, y: p.y };
      }
    }
    if (seg.length >= 2) {
      segs.push({ pts: seg, vis: segVis, limbStart, limbEnd: false, ref });
    }

    // Merge first and last segments if same visibility (wrap-around)
    if (segs.length >= 2 && segs[0].vis === segs[segs.length - 1].vis) {
      const first = segs[0];
      const last = segs[segs.length - 1];
      segs[0] = {
        pts: [...last.pts, ...first.pts.slice(1)],
        vis: first.vis,
        limbStart: last.limbStart,
        limbEnd: first.limbEnd,
        ref: first.ref,
      };
      segs.pop();
    }

    for (const s of segs) {
      const hasArc = s.limbStart && s.limbEnd;
      const path = segToPath(s.pts, hasArc, s.ref);
      if (s.vis) front += path;
      else back += path;
    }
  }
  return { front, back };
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
  const backPathRef = useRef<SVGPathElement>(null);
  const lonPathRef = useRef<SVGPathElement>(null);
  const frameRef = useRef<number>(0);
  const rotRef = useRef(0);

  useEffect(() => {
    injectStyles();

    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.35;

    function draw() {
      const { front, back } = buildContinentPaths(cx, cy, r, rotRef.current);
      const lon = buildLongitudePath(cx, cy, r, rotRef.current);
      const el = pathRef.current;
      if (el) el.setAttribute('d', front);
      const bel = backPathRef.current;
      if (bel) bel.setAttribute('d', back);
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

            {/* Back-side continents (silhouette with fill) */}
            <path
              ref={backPathRef}
              fill={stroke} fillOpacity={0.06}
              stroke={stroke}
              strokeWidth={0.5} strokeOpacity={0.12}
            />

            {/* Front-side continents */}
            <path ref={pathRef} fill={stroke} opacity={0.7} />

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
