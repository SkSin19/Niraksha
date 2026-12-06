"use client";

// Deployment map for a raid plan: every squad pack is a light beacon on the same
// schematic map as the grid twin. Beacon height = expected ₹, colour = decision
// (pending / approved / rejected), a ring marks exploration teams. An arc runs from
// the division office to each beacon with a squad marker travelling along it.

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { DIVISIONS, DIVISION_BY_CODE } from "@/lib/domain";
import { inr } from "@/lib/format";
import { readTokens, useTheme } from "@/lib/theme";
import type { Pack } from "@/lib/types";
import { feederXZ, HUB, LINKS } from "./geo";
import { type Label, LabelLayer, LabelProjector } from "./labels";

const TOKENS = ["navy", "sky", "ember", "good", "faint", "muted", "ink", "amber"] as const;
type Tok = Record<(typeof TOKENS)[number], string>;

function Beacon({ pack, x, z, h, tok, dark, onHover, onOpen, hot }: { pack: Pack; x: number; z: number; h: number; tok: Tok; dark: boolean; onHover: (p: Pack | null) => void; onOpen: (p: Pack) => void; hot: boolean }) {
  const color = pack.status === "APPROVED" ? tok.good : pack.status === "REJECTED" ? tok.faint : pack.mode === "EXPLORE" ? tok.sky : dark ? "#c7d2ff" : tok.navy;
  const col = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const squad = useRef<THREE.Mesh>(null);
  const hub = HUB[pack.division];
  const curve = useMemo(() => new THREE.QuadraticBezierCurve3(new THREE.Vector3(hub.x, 0.05, hub.z), new THREE.Vector3((hub.x + x) / 2, 1.2 + Math.hypot(x - hub.x, z - hub.z) * 0.35, (hub.z + z) / 2), new THREE.Vector3(x, 0.05, z)), [hub, x, z]);
  const rejected = pack.status === "REJECTED";
  const arc = useMemo(
    () => new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)), new THREE.LineBasicMaterial({ transparent: true, color, opacity: rejected ? 0.15 : 0.5 })),
    [curve, color, rejected],
  );
  useEffect(() => {
    if (!col.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tw = gsap.fromTo(col.current.scale, { y: 0.001 }, { y: 1, duration: 1.1, delay: pack.team * 0.06, ease: "elastic.out(1, 0.6)" });
    return () => {
      tw.kill();
    };
  }, [pack.id, pack.team]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (halo.current) {
      const s = 1 + ((t * 0.6 + pack.team * 0.17) % 1) * 1.4;
      halo.current.scale.setScalar(s);
      (halo.current.material as THREE.MeshBasicMaterial).opacity = (1 - (s - 1) / 1.4) * (pack.status === "REJECTED" ? 0.15 : 0.6);
    }
    if (squad.current && pack.status !== "REJECTED") {
      const k = (t * 0.18 + pack.team * 0.11) % 1;
      squad.current.position.copy(curve.getPoint(k));
    }
  });
  return (
    <group>
      <primitive object={arc} />
      {pack.status !== "REJECTED" && (
        <mesh ref={squad} raycast={() => null}>
          <sphereGeometry args={[0.07, 12, 8]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      )}
      <group position={[x, 0, z]}>
        <group ref={col}>
        <mesh
          position={[0, h / 2, 0]}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHover(pack);
            document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            onHover(null);
            document.body.style.cursor = "";
          }}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(pack);
          }}
        >
          <cylinderGeometry args={[hot ? 0.2 : 0.15, hot ? 0.2 : 0.15, h, 16, 1, false]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={dark ? 0.7 : 0.25} transparent opacity={pack.status === "REJECTED" ? 0.3 : 0.88} />
        </mesh>
        <mesh position={[0, h + 0.12, 0]} raycast={() => null}>
          <sphereGeometry args={[0.13, 16, 12]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent opacity={pack.status === "REJECTED" ? 0.3 : 1} />
        </mesh>
        </group>
        <mesh ref={halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} raycast={() => null}>
          <ringGeometry args={[0.28, 0.34, 40]} />
          <meshBasicMaterial color={color} transparent depthWrite={false} />
        </mesh>
        {pack.mode === "EXPLORE" && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} raycast={() => null}>
            <ringGeometry args={[0.45, 0.5, 6]} />
            <meshBasicMaterial color={tok.sky} transparent opacity={0.8} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/** Frames the beacons (plus their division offices) whenever the plan or the viewport changes. */
function FitCamera({ points }: { points: [number, number][] }) {
  const { camera, size, controls } = useThree();
  const key = points.map((p) => p.join(",")).join("|");
  useEffect(() => {
    if (!points.length) return;
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const hw = Math.max(3.5, (Math.max(...xs) - Math.min(...xs)) / 2 + 1.6);
    const hd = Math.max(2.5, (Math.max(...zs) - Math.min(...zs)) / 2 + 1.6);
    const v = THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) / 2;
    const h = Math.atan(Math.tan(v) * (size.width / Math.max(1, size.height)));
    const d = Math.max(hw / Math.tan(h), (hd * 0.8) / Math.tan(v)) * 1.35 + 2;
    camera.position.set(cx, d * 0.72, cz + d * 0.7);
    const c = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
    c?.target?.set(cx, 0, cz);
    c?.update?.();
    camera.lookAt(cx, 0, cz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size.width, size.height, camera, controls]);
  return null;
}

export default function DeployMap({ packs, ranks, height = 360, onOpen }: { packs: Pack[]; ranks: Map<string, number>; height?: number; onOpen: (p: Pack) => void }) {
  const theme = useTheme();
  const dark = theme === "dark";
  const [tok, setTok] = useState<Tok | null>(null);
  const [hover, setHover] = useState<Pack | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setTok(readTokens(TOKENS)));
    return () => cancelAnimationFrame(id);
  }, [theme]);
  const maxRs = Math.max(...packs.map((p) => p.expectedRs), 1);
  const used = new Set(packs.map((p) => p.division));
  const links = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pts: number[] = [];
    for (const [a, b] of LINKS) pts.push(HUB[a].x, 0.02, HUB[a].z, HUB[b].x, 0.02, HUB[b].z);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  const grid = useMemo(() => {
    if (!tok) return null;
    const g = new THREE.GridHelper(40, 40, tok.faint, tok.faint);
    (g.material as THREE.LineBasicMaterial).transparent = true;
    (g.material as THREE.LineBasicMaterial).opacity = 0.45;
    return g;
  }, [tok]);
  const totals = packs.reduce((s, p) => (p.status !== "REJECTED" ? s + p.expectedRs : s), 0);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const labels: Label[] = useMemo(() => {
    const out: Label[] = DIVISIONS.map((d) => ({
      id: d.code,
      pos: [HUB[d.code].x, -0.05, HUB[d.code].z + 0.75] as [number, number, number],
      node: <span className={`whitespace-nowrap text-[11px] ${used.has(d.code) ? "font-semibold text-ink" : "text-muted"}`}>{d.name}</span>,
    }));
    for (const pack of packs) {
      const [x, z] = feederXZ(pack.division, ranks.get(pack.feeder) ?? pack.team);
      out.push({
        id: pack.id,
        pos: [x, 0.4 + (pack.expectedRs / maxRs) * 3.2 + 0.45, z],
        node: <span className="rounded bg-surface/80 px-1 text-[10px] font-semibold text-ink tnum">T{pack.team}</span>,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packs, ranks, maxRs]);
  return (
    <div className="relative w-full" style={{ height }} role="img" aria-label={`3D deployment map of ${packs.length} squad packs, expected ${inr(totals)}`}>
      {tok && (
        <Canvas dpr={[1, 1.75]} camera={{ fov: 38, position: [0, 13, 13] }} gl={{ antialias: true, alpha: true }} fallback={<div className="p-6 text-sm text-muted">3D view needs WebGL.</div>}>
          <ambientLight intensity={dark ? 0.6 : 0.9} />
          <directionalLight position={[5, 12, 6]} intensity={1.2} />
          {grid && <primitive object={grid} position={[0, -0.01, 0]} />}
          <LabelProjector layer={layer} />
          <lineSegments geometry={links}>
            <lineBasicMaterial color={dark ? "#c7d2ff" : tok.navy} transparent opacity={0.25} />
          </lineSegments>
          {DIVISIONS.map((d) => {
            const p = HUB[d.code];
            const on = used.has(d.code);
            return (
              <group key={d.code} position={[p.x, 0, p.z]}>
                <mesh position={[0, 0.12, 0]}>
                  <boxGeometry args={[0.5, 0.24, 0.5]} />
                  <meshStandardMaterial color={on ? tok.ember : tok.faint} emissive={on ? tok.ember : "#000"} emissiveIntensity={on && dark ? 0.5 : 0.1} />
                </mesh>
              </group>
            );
          })}
          {packs.map((pack) => {
            const [x, z] = feederXZ(pack.division, ranks.get(pack.feeder) ?? pack.team);
            const h = 0.4 + (pack.expectedRs / maxRs) * 3.2;
            return (
              <Beacon key={pack.id} pack={pack} x={x} z={z} h={h} tok={tok} dark={dark} onHover={setHover} onOpen={onOpen} hot={hover?.id === pack.id} />
            );
          })}
          <FitCamera
            points={packs.flatMap((pack) => {
              const hub = HUB[pack.division];
              return [feederXZ(pack.division, ranks.get(pack.feeder) ?? pack.team), [hub.x, hub.z] as [number, number]];
            })}
          />
          <OrbitControls makeDefault enablePan enableDamping minDistance={4} maxDistance={40} maxPolarAngle={1.25} />
        </Canvas>
      )}
      <LabelLayer labels={labels} layer={setLayer} />
      {hover && (
        <div className="pointer-events-none absolute left-3 top-3 w-64 rounded-xl border border-line bg-surface/95 p-3 text-[12px] shadow-xl backdrop-blur">
          <p className="text-[13px] font-semibold text-ink">
            Team {hover.team} · <span className="font-mono">{hover.feeder}</span>
          </p>
          <p className="text-muted">
            {DIVISION_BY_CODE[hover.division].name} · {hover.mode === "EXPLORE" ? "exploration" : "top value"} · {hover.items.filter((i) => !i.removed).length} visits
          </p>
          <p className="mt-1 font-semibold text-ink tnum">
            {inr(hover.expectedRs)} <span className="font-normal text-muted">expected</span>
          </p>
          <p className="mt-0.5 text-muted">{hover.status.toLowerCase()} · click to jump to the pack</p>
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-xl border border-line bg-surface/80 px-3 py-2 text-[11px] text-muted backdrop-blur">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-navy" /> pending
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-good" /> approved
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-faint" /> rejected
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full border-2 border-sky" /> exploration
        </span>
        <span>height = expected ₹</span>
      </div>
    </div>
  );
}
