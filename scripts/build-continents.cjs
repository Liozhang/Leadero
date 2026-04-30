/**
 * build-continents.cjs — Generate continent outline data for GlobeSpinner.
 *
 * Reads Natural Earth 110m TopoJSON (world-atlas), extracts polygon rings,
 * simplifies with Douglas-Peucker, and outputs a TypeScript module.
 *
 * Usage: node scripts/build-continents.cjs
 */

'use strict';

const fs = require('fs');
const path = require('path');
const topojson = require('topojson-client');
const worldData = require('world-atlas/land-110m.json');

const OUTPUT = path.join(__dirname, '..', 'src', 'react', 'data', 'continents.ts');
const MIN_POINTS = 10;        // Skip islands smaller than this (after simplification)
const TOLERANCE = 0.5;         // Douglas-Peucker tolerance in degrees (~55km)

// ─── Douglas-Peucker Simplification ─────────────────────────────────

function perpendicularDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function douglasPeucker(coords, tol) {
  if (coords.length <= 2) return coords.slice();
  let maxDist = 0, maxIdx = 0;
  const first = coords[0], last = coords[coords.length - 1];
  for (let i = 1; i < coords.length - 1; i++) {
    const d = perpendicularDist(coords[i][0], coords[i][1], first[0], first[1], last[0], last[1]);
    if (d > maxDist) { maxDist = d; maxIdx = i; }
  }
  if (maxDist > tol) {
    const left = douglasPeucker(coords.slice(0, maxIdx + 1), tol);
    const right = douglasPeucker(coords.slice(maxIdx), tol);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

// ─── Ring Processing ─────────────────────────────────────────────────

function closeRing(ring) {
  const f = ring[0], l = ring[ring.length - 1];
  if (f[0] !== l[0] || f[1] !== l[1]) ring.push([f[0], f[1]]);
  return ring;
}

function formatCoord(c) {
  return `[${c[0].toFixed(1)},${c[1].toFixed(1)}]`;
}

// ─── Main ───────────────────────────────────────────────────────────

function main() {
  const collection = topojson.feature(worldData, worldData.objects.land);
  const geom = collection.features[0].geometry;

  if (geom.type !== 'MultiPolygon') {
    process.stderr.write('Expected MultiPolygon geometry\n');
    process.exit(1);
  }

  const polygons = [];
  let totalPoints = 0;

  for (const polygon of geom.coordinates) {
    // Each polygon may have multiple rings; use the outer ring (first one, largest)
    for (const ring of polygon) {
      const simplified = douglasPeucker(ring, TOLERANCE);
      if (simplified.length < MIN_POINTS) continue;

      const closed = closeRing(simplified);
      polygons.push(closed);
      totalPoints += closed.length;
    }
  }

  // Sort by ring size descending (major continents first)
  polygons.sort((a, b) => b.length - a.length);

  // Build TypeScript output
  const lines = [
    '/**',
    ` * Continent outlines for GlobeSpinner orthographic projection.`,
    ` * Generated from Natural Earth 110m (world-atlas).`,
    ` * ${polygons.length} polygons, ${totalPoints} coordinate pairs.`,
    ` * Douglas-Peucker tolerance: ${TOLERANCE}°`,
    ' *',
    ' * Auto-generated — do not edit manually.',
    ' * Regenerate: node scripts/build-continents.cjs',
    ' */',
    '',
    `export const CONTINENTS: [number, number][][] = [`,
  ];

  for (const poly of polygons) {
    const formatted = poly.map(formatCoord).join(',');
    lines.push('  [' + formatted + '],');
  }

  lines.push('];');
  lines.push('');

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, lines.join('\n'), 'utf-8');

  process.stdout.write(
    `Generated ${OUTPUT}\n` +
    `  ${polygons.length} polygons, ${totalPoints} coordinate pairs\n`
  );
}

main();
