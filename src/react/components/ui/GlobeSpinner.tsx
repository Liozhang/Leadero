/**
 * GlobeSpinner — A monochrome rotating globe loading indicator.
 * Features real continent outlines, orthographic projection with
 * axial rotation (requestAnimationFrame), and an orbital ring.
 * Pure SVG + CSS, XUL-safe (React JSX).
 *
 * Rendering: two layers of the same all-polygon path with different
 * gradient masks. No front/back splitting → zero flickering.
 */

import React, { useRef, useEffect, useMemo } from "react";
import { CONTINENTS } from "../../data/continents";
import { getString } from "../../utils/locale";

interface GlobeSpinnerProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

/**
 * Precomputed rotation frames. FRAME_COUNT discrete rotations are baked once
 * per unique `size`; the rAF loop interpolates an index from elapsed time and
 * calls setAttribute.
 *
 * Timing: rotation uses performance.now() so speed is independent of monitor
 * refresh rate. 72 frames × 5° = one full 360° loop, completed in ROTATION_PERIOD_MS.
 *
 * Memory cost: 72 × (continent path ~10 KB + longitude path ~50 KB) ≈ 4 MB
 * peak, freed when the component unmounts. Acceptable for a transient loader.
 */
const FRAME_COUNT = 72; // 0°, 5°, 10°, ..., 355°
const FRAME_STEP_DEG = 5; // 360 / 72 — adjacent cached frames differ by 5°
const ROTATION_PERIOD_MS = 36000; // 36 seconds per full rotation, consistent across refresh rates

/** Orthographic projection: lon/lat → unit circle x/y. */
function project(
  lon: number,
  lat: number,
  rot: number,
): { x: number; y: number } {
  const lr = (lon * Math.PI) / 180;
  const pr = (lat * Math.PI) / 180;
  const r0 = (rot * Math.PI) / 180;
  return {
    x: Math.cos(pr) * Math.sin(lr - r0),
    y: -Math.sin(pr),
  };
}

/** Build SVG path for all continent polygons.
 *  No front/back splitting — path topology is stable every frame. */
function buildContinentPath(
  cx: number,
  cy: number,
  r: number,
  rot: number,
): string {
  let d = "";
  for (const poly of CONTINENTS) {
    if (poly.length < 3) continue;
    for (let i = 0; i < poly.length; i++) {
      const p = project(poly[i][0], poly[i][1], rot);
      d +=
        (i === 0 ? "M" : "L") +
        (cx + p.x * r).toFixed(1) +
        "," +
        (cy + p.y * r).toFixed(1);
    }
    d += "Z";
  }
  return d;
}

/** Build SVG path for longitude lines (meridians) visible on the front hemisphere. */
function buildLongitudePath(
  cx: number,
  cy: number,
  r: number,
  rot: number,
): string {
  let d = "";
  for (let lon = -180; lon < 180; lon += 30) {
    let moved = false;
    for (let lat = -90; lat <= 90; lat += 3) {
      const lr = (lon * Math.PI) / 180;
      const pr = (lat * Math.PI) / 180;
      const r0 = (rot * Math.PI) / 180;
      const cosC = Math.cos(pr) * Math.cos(lr - r0);
      if (cosC > 0) {
        const x = Math.cos(pr) * Math.sin(lr - r0);
        const y = -Math.sin(pr);
        d +=
          (moved ? "L" : "M") +
          (cx + x * r).toFixed(1) +
          "," +
          (cy + y * r).toFixed(1);
        moved = true;
      } else {
        moved = false;
      }
    }
  }
  return d;
}

/** Precompute FRAME_COUNT discrete rotation frames for the given globe geometry.
 *  Returns { continentPaths, longitudePaths } arrays of length FRAME_COUNT.
 *  Expensive trig runs only once per (size); rAF afterwards is pure setAttribute. */
function precomputeFrames(
  cx: number,
  cy: number,
  r: number,
): {
  continentPaths: string[];
  longitudePaths: string[];
} {
  const continentPaths: string[] = new Array(FRAME_COUNT);
  const longitudePaths: string[] = new Array(FRAME_COUNT);
  for (let i = 0; i < FRAME_COUNT; i++) {
    // Original code used rot and decremented; sign/offset don't matter because
    // the loop is periodic. We just sample distinct rotations across the period.
    const rot = -i * FRAME_STEP_DEG;
    continentPaths[i] = buildContinentPath(cx, cy, r, rot);
    longitudePaths[i] = buildLongitudePath(cx, cy, r, rot);
  }
  return { continentPaths, longitudePaths };
}

export const GlobeSpinner: React.FC<GlobeSpinnerProps> = ({
  size = 200,
  className = "",
  animated = true,
}) => {
  // Respect prefers-reduced-motion: freeze the globe (static draw) when requested.
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const animatedEffective = animated && !prefersReducedMotion;

  const pathRef = useRef<SVGPathElement>(null);
  const lonPathRef = useRef<SVGPathElement>(null);
  const frameRef = useRef<number>(0);
  // Current cached-frame index in [0, FRAME_COUNT). rAF only mutates this int.
  const idxRef = useRef(0);

  // Precompute all path strings once per unique `size`. Trig runs here only.
  const { continentPaths, longitudePaths } = useMemo(() => {
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.35;
    return precomputeFrames(cx, cy, r);
  }, [size]);

  useEffect(() => {
    const applyFrame = (idx: number) => {
      const el = pathRef.current;
      if (el) el.setAttribute("d", continentPaths[idx]);
      const lel = lonPathRef.current;
      if (lel) lel.setAttribute("d", longitudePaths[idx]);
    };

    applyFrame(idxRef.current);

    if (!animatedEffective) return; // Static mode — just draw once

    // Time-based animation: speed is independent of monitor refresh rate.
    const startTime = performance.now();
    function draw(now: number) {
      const elapsed = now - startTime;
      idxRef.current =
        Math.floor((elapsed / ROTATION_PERIOD_MS) * FRAME_COUNT) % FRAME_COUNT;
      applyFrame(idxRef.current);
      frameRef.current = requestAnimationFrame(draw);
    }

    frameRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameRef.current);
  }, [continentPaths, longitudePaths, animatedEffective]);

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.35;
  const stroke = "var(--fill-tertiary)";

  return (
    <div
      className={className}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
      }}
      aria-busy="true"
      aria-label={getString("markdown-loading")}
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
          {/* Radial gradient mask: bright center → dark edge.
              Simulates sphere curvature; back-side projections
              at the globe edge are naturally suppressed. */}
          <radialGradient id="globe-edge-fade">
            <stop
              offset="0%"
              stopColor="var(--material-sidepane)"
              stopOpacity="1"
            />
            <stop
              offset="50%"
              stopColor="var(--material-sidepane)"
              stopOpacity="1"
            />
            <stop
              offset="100%"
              stopColor="var(--fill-primary)"
              stopOpacity="1"
            />
          </radialGradient>
          <mask id="globe-mask">
            <circle cx={cx} cy={cy} r={r} fill="url(#globe-edge-fade)" />
          </mask>
        </defs>

        {/* OrbitRings — inline SVG, preserved from original GlobeSpinner animation */}
        <g style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <circle
            cx={cx}
            cy={cy}
            r={r * 1.2}
            fill="none"
            stroke={stroke}
            strokeWidth={1.2}
            strokeDasharray={`${(2 * Math.PI * r * 1.2 * 75) / 360} ${(2 * Math.PI * r * 1.2 * 45) / 360}`}
            strokeLinecap="round"
            opacity={0.25}
            style={{
              animation: `${animatedEffective ? "spin-orbit 6s linear infinite, le-breathe 4s ease-in-out infinite" : ""}`,
              transformOrigin: `${cx}px ${cy}px`,
              animationPlayState: animatedEffective ? "running" : "paused",
            }}
          />
          <circle
            cx={cx}
            cy={cy}
            r={r * 1.1}
            fill="none"
            stroke={stroke}
            strokeWidth={0.8}
            strokeDasharray={`${(2 * Math.PI * r * 1.1 * 50) / 360} ${(2 * Math.PI * r * 1.1 * 40) / 360}`}
            strokeLinecap="round"
            opacity={0.15}
            style={{
              animation: `${animatedEffective ? "spin-orbit-reverse 9s linear infinite, le-breathe 4s ease-in-out infinite" : ""}`,
              transformOrigin: `${cx}px ${cy}px`,
              animationPlayState: animatedEffective ? "running" : "paused",
            }}
          />
        </g>

        {/* Globe group — 23.5° axial tilt */}
        <g
          style={{
            transform: "rotate(23.5deg)",
            transformOrigin: `${cx}px ${cy}px`,
          }}
        >
          <g
            style={{
              transformOrigin: `${cx}px ${cy}px`,
            }}
          >
            {/* Atmosphere glow */}
            <circle cx={cx} cy={cy} r={r * 1.08} fill={stroke} opacity={0.04} />

            {/* Globe sphere */}
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="var(--material-sidepane)"
              stroke={stroke}
              strokeWidth={1}
            />

            {/* Latitude grid lines (±30°, ±60°) */}
            {[30, -30, 60, -60].map((lat) => {
              const phi = (lat * Math.PI) / 180;
              const ry = r * Math.cos(phi);
              const yo = -r * Math.sin(phi);
              return (
                <ellipse
                  key={`lat-${lat}`}
                  cx={cx}
                  cy={cy + yo}
                  rx={ry * 0.92}
                  ry={ry * 0.25}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={0.4}
                  opacity={0.2}
                />
              );
            })}

            {/* Equator */}
            <ellipse
              cx={cx}
              cy={cy}
              rx={r}
              ry={r * 0.08}
              fill="none"
              stroke={stroke}
              strokeWidth={0.5}
              opacity={0.3}
            />

            {/* Longitude lines (dynamic, rotate with globe) */}
            <path
              ref={lonPathRef}
              fill="none"
              stroke={stroke}
              strokeWidth={0.4}
              opacity={0.2}
            />

            {/* Continent path — all polygons, no splitting, gradient mask for depth.
                Same path data used every frame; only vertex positions change smoothly. */}
            <path
              ref={pathRef}
              fill={stroke}
              opacity={0.6}
              clipPath="url(#globe-clip)"
              mask="url(#globe-mask)"
            />

            {/* Specular highlight */}
            <circle
              cx={cx - r * 0.25}
              cy={cy - r * 0.25}
              r={r * 0.15}
              fill="var(--material-sidepane)"
              opacity={0.15}
            />
          </g>
        </g>
      </svg>
    </div>
  );
};

export default GlobeSpinner;
