"use client";

// Load terrain: a feeder's 15-minute load curve for each of the last 12 months as a
// 3D surface (x = time of day, z = month, height = MW). Hooking shows up as a ridge
// along the night and evening bands; seasonal pump load as a swell across months.

import { OrbitControls } from "@react-three/drei";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { monthLabel } from "@/lib/domain";
import { readTokens, useTheme } from "@/lib/theme";
import { type Label, LabelLayer, LabelProjector } from "./labels";

const W = 12; // x extent (24 h)
const D = 6; // z extent (12 months)
const H = 3.2; // max height

const TOKENS = ["sky", "ember", "amber", "navy", "faint", "muted", "ink"] as const;

function Surface({ rows, tok, dark, onHover }: { rows: number[][]; tok: Record<(typeof TOKENS)[number], string>; dark: boolean; onHover: (h: { m: number; q: number; v: number; p: THREE.Vector3; sx: number; sy: number } | null) => void }) {
  const max = useMemo(() => Math.max(...rows.flat(), 1e-6), [rows]);
  const geo = useMemo(() => {
    const nx = rows[0].length;
    const nz = rows.length;
    const g = new THREE.PlaneGeometry(W, D, nx - 1, nz - 1);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const lo = new THREE.Color(tok.sky);
    const mid = new THREE.Color(tok.amber);
    const hi = new THREE.Color(tok.ember);
    const c = new THREE.Color();
    for (let iz = 0; iz < nz; iz++)
      for (let ix = 0; ix < nx; ix++) {
        const i = iz * nx + ix;
        const v = rows[iz][ix] / max;
        pos.setY(i, v * H);
        if (v < 0.6) c.copy(lo).lerp(mid, v / 0.6);
        else c.copy(mid).lerp(hi, (v - 0.6) / 0.4);
        colors.set([c.r, c.g, c.b], i * 3);
      }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [rows, max, tok]);

  const hover = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const nx = rows[0].length;
    const nz = rows.length;
    const q = Math.round(((e.point.x + W / 2) / W) * (nx - 1));
    const m = Math.round(((e.point.z + D / 2) / D) * (nz - 1));
    if (q < 0 || q >= nx || m < 0 || m >= nz) return;
    onHover({ m, q, v: rows[m][q], p: new THREE.Vector3(e.point.x, (rows[m][q] / max) * H, e.point.z), sx: e.nativeEvent.offsetX, sy: e.nativeEvent.offsetY });
  };
  return (
    <group>
      <mesh geometry={geo} onPointerMove={hover} onPointerOut={() => onHover(null)}>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.55} metalness={0.05} emissive={dark ? "#ffffff" : "#000000"} emissiveIntensity={dark ? 0.06 : 0} transparent opacity={0.95} />
      </mesh>
      <mesh geometry={geo} raycast={() => null}>
        <meshBasicMaterial wireframe color={dark ? "#ffffff" : tok.navy} transparent opacity={dark ? 0.07 : 0.08} />
      </mesh>
    </group>
  );
}

function Bands({ tok }: { tok: Record<(typeof TOKENS)[number], string> }) {
  // night 00–05 and evening 18–22 bands on the floor
  const x = (q: number) => -W / 2 + (q / 95) * W;
  const band = (a: number, b: number, color: string, label: string) => (
    <group key={label}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(x(a) + x(b)) / 2, 0.005, 0]}>
        <planeGeometry args={[x(b) - x(a), D]} />
        <meshBasicMaterial color={color} transparent opacity={0.12} depthWrite={false} />
      </mesh>
    </group>
  );
  return (
    <>
      {band(0, 20, tok.navy, "night 00–05")}
      {band(72, 88, tok.ember, "evening 18–22")}
    </>
  );
}

export default function LoadTerrain({ months, height = 340 }: { months: { month: string; values: number[] }[]; height?: number }) {
  const theme = useTheme();
  const dark = theme === "dark";
  const [tok, setTok] = useState<Record<(typeof TOKENS)[number], string> | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setTok(readTokens(TOKENS)));
    return () => cancelAnimationFrame(id);
  }, [theme]);
  const [hover, setHover] = useState<{ m: number; q: number; v: number; p: THREE.Vector3; sx: number; sy: number } | null>(null);
  const rows = useMemo(() => months.map((m) => m.values), [months]);
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const labels: Label[] = useMemo(() => {
    const Y = -1; // the terrain group sits 1 unit down
    const qx = (q: number) => -W / 2 + (q / 95) * W;
    const out: Label[] = [0, 4, 8, 12, 16, 20, 24].map((h) => ({
      id: `h${h}`,
      pos: [qx(Math.min(95, h * 4)), Y, -D / 2 - 0.45] as [number, number, number],
      node: <span className="text-[10px] text-muted tnum">{String(h).padStart(2, "0")}h</span>,
    }));
    months.forEach((m, i) => {
      if (i % 2 === 0 || i === months.length - 1)
        out.push({
          id: m.month,
          pos: [-W / 2 - 0.75, Y, -D / 2 + (i / Math.max(1, months.length - 1)) * D],
          node: <span className="whitespace-nowrap text-[10px] text-muted">{monthLabel(m.month)}</span>,
        });
    });
    out.push(
      { id: "night", pos: [(qx(0) + qx(20)) / 2, Y, D / 2 + 0.55], node: <span className="whitespace-nowrap text-[10.5px] font-medium text-navy">night 00–05</span> },
      { id: "eve", pos: [(qx(72) + qx(88)) / 2, Y, D / 2 + 0.55], node: <span className="whitespace-nowrap text-[10.5px] font-medium text-ember">evening 18–22</span> },
    );
    return out;
  }, [months]);
  if (!rows.length) return null;
  const hh = (q: number) => `${String(Math.floor(q / 4)).padStart(2, "0")}:${String((q % 4) * 15).padStart(2, "0")}`;
  return (
    <div className="relative w-full" style={{ height }} role="img" aria-label="3D load terrain: 15-minute load for each of the last 12 months. Drag to rotate.">
      {tok && (
        <Canvas dpr={[1, 1.75]} camera={{ fov: 40, position: [9, 7, 9] }} gl={{ antialias: true, alpha: true }} fallback={<div className="p-6 text-sm text-muted">3D view needs WebGL.</div>}>
          <ambientLight intensity={dark ? 0.6 : 0.9} />
          <directionalLight position={[5, 10, 6]} intensity={1.3} />
          <directionalLight position={[-6, 4, -4]} intensity={0.4} color={tok.sky} />
          <LabelProjector layer={layer} />
          <group position={[0, -1, 0]}>
            <Surface rows={rows} tok={tok} dark={dark} onHover={setHover} />
            <Bands tok={tok} />
            {hover && (
              <group>
                <mesh position={hover.p}>
                  <sphereGeometry args={[0.09, 16, 12]} />
                  <meshBasicMaterial color={dark ? "#ffffff" : tok.ink} />
                </mesh>
              </group>
            )}
          </group>
          <OrbitControls enablePan={false} enableDamping autoRotate={!reduced && !hover} autoRotateSpeed={0.6} minDistance={7} maxDistance={22} maxPolarAngle={1.35} />
        </Canvas>
      )}
      <LabelLayer labels={labels} layer={setLayer} />
      {hover && (
        <div className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-line bg-surface/95 px-2 py-1 text-[11px] shadow-lg" style={{ left: hover.sx, top: hover.sy, transform: "translate(-50%, -140%)" }}>
          <b className="text-ink">{monthLabel(months[hover.m].month)}</b> <span className="text-muted">{hh(hover.q)}</span> <b className="tnum text-ink">{hover.v.toFixed(2)} MW</b>
        </div>
      )}
      <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-muted">drag to rotate · hover for MW · colour = load (sky → ember)</p>
    </div>
  );
}
