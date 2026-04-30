/**
 * GlobeSpinner — A monochrome rotating globe loading indicator.
 * Features real continent outlines, orthographic projection with
 * axial rotation (requestAnimationFrame), and an orbital ring.
 * Pure SVG + CSS, XUL-safe (React JSX).
 */

import React, { useRef, useEffect } from 'react';

interface GlobeSpinnerProps {
  size?: number;
  className?: string;
}

/**
 * Simplified continent outlines (lon, lat) for orthographic projection.
 * Data source: Natural Earth 110m, heavily simplified for compactness.
 */
const CONTINENTS: [number, number][][] = [
  [[-130,50],[-125,55],[-120,60],[-115,63],[-100,65],[-90,68],[-80,70],[-70,68],[-65,62],[-60,55],[-65,48],[-68,44],[-70,42],[-75,38],[-78,35],[-82,30],[-82,25],[-85,28],[-90,30],[-95,28],[-97,26],[-100,28],[-105,32],[-110,32],[-115,34],[-120,35],[-122,38],[-124,42],[-126,46],[-130,50]],
  [[-80,10],[-75,12],[-70,12],[-62,10],[-55,6],[-50,3],[-45,-2],[-40,-5],[-35,-8],[-35,-12],[-38,-16],[-40,-20],[-42,-23],[-46,-24],[-48,-28],[-50,-30],[-52,-33],[-55,-35],[-58,-38],[-62,-40],[-65,-43],[-68,-48],[-70,-52],[-72,-50],[-73,-46],[-74,-42],[-72,-38],[-70,-35],[-70,-30],[-72,-25],[-75,-20],[-77,-15],[-80,-5],[-78,0],[-75,5],[-80,10]],
  [[-10,36],[-8,38],[-10,40],[-8,43],[-2,44],[0,44],[3,43],[5,44],[3,46],[0,48],[-2,49],[-5,48],[-8,48],[-10,50],[-6,52],[-3,54],[2,52],[5,52],[8,54],[10,55],[12,55],[14,54],[16,54],[18,56],[20,58],[22,60],[25,62],[28,65],[30,68],[28,70],[22,70],[18,68],[14,66],[10,64],[8,60],[6,58],[4,56],[2,54],[0,52],[-2,50],[-5,48],[-8,46],[-8,44],[-6,42],[-3,40],[0,38],[2,36],[0,35],[-5,36],[-10,36]],
  [[-15,30],[-17,22],[-17,15],[-16,12],[-12,8],[-8,5],[-5,5],[0,5],[5,4],[8,4],[10,2],[10,0],[12,-2],[15,-4],[18,-5],[22,-5],[28,-8],[32,-10],[36,-12],[40,-15],[42,-18],[44,-22],[42,-25],[38,-28],[35,-30],[32,-33],[28,-34],[25,-33],[22,-30],[18,-28],[15,-25],[12,-18],[12,-12],[10,-8],[8,-4],[5,0],[3,4],[0,5],[-5,5],[-8,8],[-12,10],[-15,12],[-17,15],[-17,22],[-15,30]],
  [[28,40],[32,38],[35,36],[38,34],[40,32],[42,28],[45,25],[48,22],[50,18],[55,15],[58,12],[62,10],[65,8],[68,10],[72,12],[75,15],[78,18],[80,15],[82,12],[85,15],[88,18],[90,22],[92,20],[95,18],[98,16],[100,14],[102,12],[104,10],[106,12],[108,16],[110,20],[112,22],[115,25],[118,28],[120,30],[122,32],[125,34],[128,36],[130,38],[132,40],[134,42],[138,44],[140,46],[142,48],[145,50],[148,52],[150,55],[155,58],[160,60],[165,62],[170,65],[175,68],[180,70],[170,72],[160,72],[150,70],[140,68],[130,65],[120,62],[110,60],[100,58],[90,55],[80,52],[70,50],[60,48],[50,45],[42,42],[38,40],[35,42],[32,44],[30,42],[28,40]],
  [[115,-15],[118,-18],[120,-22],[122,-25],[125,-28],[128,-30],[132,-32],[135,-34],[138,-36],[140,-38],[142,-38],[145,-38],[148,-36],[150,-34],[152,-30],[153,-28],[152,-25],[150,-22],[148,-20],[145,-16],[142,-14],[140,-12],[138,-12],[135,-13],[132,-14],[128,-14],[125,-14],[122,-15],[118,-15],[115,-15]],
  [[-55,60],[-50,62],[-45,64],[-40,66],[-35,68],[-25,70],[-20,72],[-18,75],[-20,78],[-25,80],[-35,82],[-42,82],[-48,80],[-52,78],[-55,75],[-58,72],[-55,68],[-55,60]],
  [[-8,50],[-6,52],[-5,54],[-4,56],[-3,58],[-4,58],[-5,57],[-6,55],[-7,54],[-8,52],[-8,50]],
  [[130,31],[132,33],[134,35],[136,36],[138,38],[140,40],[141,42],[142,44],[145,44],[145,42],[143,40],[141,38],[140,36],[138,34],[136,33],[132,31],[130,31]],
  [[96,5],[100,2],[104,-2],[106,-4],[108,-6],[110,-7],[112,-8],[115,-8],[118,-8],[120,-6],[118,-4],[115,-2],[112,0],[108,2],[104,4],[100,5],[96,5]],
  [[168,-36],[170,-38],[172,-40],[174,-42],[176,-44],[178,-46],[176,-46],[174,-44],[172,-42],[170,-40],[168,-38],[166,-36],[168,-36]],
];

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

/** Build SVG paths for front and back hemisphere continent polygons. */
function buildContinentPaths(
  cx: number, cy: number, r: number, rot: number
): { front: string; back: string } {
  let front = '';
  let back = '';
  const toPath = (points: { x: number; y: number }[]): string => {
    if (points.length < 3) return '';
    let d = '';
    for (let i = 0; i < points.length; i++) {
      d += (i === 0 ? 'M' : 'L') + (cx + points[i].x * r).toFixed(1) + ',' + (cy + points[i].y * r).toFixed(1);
    }
    return d + 'Z';
  };
  for (const pts of CONTINENTS) {
    const fPts: { x: number; y: number }[] = [];
    const bPts: { x: number; y: number }[] = [];
    for (const [lon, lat] of pts) {
      const p = project(lon, lat, rot);
      (p.vis ? fPts : bPts).push(p);
    }
    front += toPath(fPts);
    back += toPath(bPts);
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
