// Schematic map for the 3D scenes: division hubs sit at their real relative positions
// (longitude → x, latitude → −z), relaxed so neighbouring hubs do not overlap, and each
// feeder sits on a sunflower spiral around its hub (deterministic from its rank).
import { DIVISIONS } from "@/lib/domain";

const MIN_GAP = 4.4;

function layoutHubs() {
  const pts = DIVISIONS.map((d) => ({ code: d.code, x: (d.lng - 83.8) * 9, z: -(d.lat - 19.35) * 9 }));
  for (let it = 0; it < 400; it++) {
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].x - pts[i].x;
        const dz = pts[j].z - pts[i].z;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d < MIN_GAP) {
          const push = (MIN_GAP - d) / 2;
          pts[i].x -= (dx / d) * push;
          pts[i].z -= (dz / d) * push;
          pts[j].x += (dx / d) * push;
          pts[j].z += (dz / d) * push;
        }
      }
  }
  // centre and fit into roughly x ∈ [−11, 11], z ∈ [−6, 6]
  const cx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
  const cz = (Math.min(...pts.map((p) => p.z)) + Math.max(...pts.map((p) => p.z))) / 2;
  const span = Math.max(...pts.map((p) => Math.abs(p.x - cx) / 11), ...pts.map((p) => Math.abs(p.z - cz) / 6));
  const k = span > 1 ? 1 / span : 1;
  return Object.fromEntries(pts.map((p) => [p.code, { x: (p.x - cx) * k, z: (p.z - cz) * k }])) as Record<string, { x: number; z: number }>;
}

export const HUB = layoutHubs();

/** links of the 132/33 kV backbone: each hub to its two nearest neighbours */
export const LINKS: [string, string][] = (() => {
  const codes = Object.keys(HUB);
  const set = new Set<string>();
  for (const a of codes) {
    const near = codes
      .filter((b) => b !== a)
      .sort((b, c) => Math.hypot(HUB[b].x - HUB[a].x, HUB[b].z - HUB[a].z) - Math.hypot(HUB[c].x - HUB[a].x, HUB[c].z - HUB[a].z))
      .slice(0, 2);
    for (const b of near) set.add([a, b].sort().join("|"));
  }
  return Array.from(set, (s) => s.split("|") as [string, string]);
})();

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** feeder position around its hub; `rank` is its index among the division's feeders sorted by code */
export function feederXZ(division: string, rank: number): [number, number] {
  const h = HUB[division] ?? { x: 0, z: 0 };
  const r = 0.75 + 0.3 * Math.sqrt(rank + 1);
  const a = rank * GOLDEN + division.charCodeAt(0);
  return [h.x + Math.cos(a) * r, h.z + Math.sin(a) * r];
}

/** rank of every feeder within its division (sorted by code) */
export function feederRanks(codes: { code: string; division: string }[]): Map<string, number> {
  const byDiv = new Map<string, string[]>();
  for (const f of codes) byDiv.set(f.division, [...(byDiv.get(f.division) ?? []), f.code]);
  const out = new Map<string, number>();
  for (const list of byDiv.values()) list.sort().forEach((c, i) => out.set(c, i));
  return out;
}

/** half-width (x) and half-depth (z) of the map including the feeder spirals */
export const EXTENT = (() => {
  const xs = Object.values(HUB).map((p) => Math.abs(p.x));
  const zs = Object.values(HUB).map((p) => Math.abs(p.z));
  return { hw: Math.max(...xs) + 2.3, hd: Math.max(...zs) + 2.3 };
})();
