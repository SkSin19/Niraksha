"use client";

// "Grid twin": the pilot DISCOM as a living 3D network.
//  - division hubs: hexagonal towers, height = AT&C loss, colour = loss band
//  - feeders: lines from each hub to a node on a spiral; node size = input energy
//  - energy particles flow hub → feeder; a share proportional to commercial loss
//    "leaks" off the line in ember, so the worst feeders visibly bleed
//  - feeders billing below the model's range pulse
// Hover for details, click a hub or a feeder to open it.

import { OrbitControls } from "@react-three/drei";
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { DIVISION_BY_CODE, FEEDER_TYPE_LABEL } from "@/lib/domain";
import { inr, pct, pp } from "@/lib/format";
import { readTokens, useTheme } from "@/lib/theme";
import type { FeederSummary, Overview } from "@/lib/types";
import { EXTENT, feederRanks, feederXZ, HUB, LINKS } from "./geo";
import { type Label, LabelLayer, LabelProjector } from "./labels";

type Division = Overview["divisions"][number];
const TOKENS = ["navy", "sky", "ember", "ember-2", "good", "amber", "bad", "ink", "muted", "faint", "line", "surface"] as const;
type Tok = Record<(typeof TOKENS)[number], string>;

function useTokens(): Tok | null {
  const theme = useTheme();
  const [tok, setTok] = useState<Tok | null>(null);
  useEffect(() => {
    // wait a frame so the new theme's variables are applied
    const id = requestAnimationFrame(() => setTok(readTokens(TOKENS)));
    return () => cancelAnimationFrame(id);
  }, [theme]);
  return tok;
}

const lossColor = (atc: number, t: Tok) => (atc > 0.3 ? t.bad : atc > 0.2 ? t.ember : atc > 0.13 ? t.amber : t.good);

// ------------------------------------------------------------------ hubs

function Hub({ d, tok, onHover, onOpen, dark }: { d: Division; tok: Tok; onHover: (d: Division | null) => void; onOpen: (d: Division) => void; dark: boolean }) {
  const p = HUB[d.code];
  const h = 0.35 + d.atc * 7;
  const color = lossColor(d.atc, tok);
  const ring = useRef<THREE.Mesh>(null);
  const tower = useRef<THREE.Group>(null);
  const [hot, setHot] = useState(false);
  useFrame(({ clock }) => {
    if (ring.current) {
      const s = 1 + ((clock.elapsedTime * 0.5 + p.x * 0.1) % 1) * 1.6;
      ring.current.scale.setScalar(s);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - (s - 1) / 1.6) * (dark ? 0.55 : 0.4);
    }
    if (tower.current) tower.current.scale.y = THREE.MathUtils.lerp(tower.current.scale.y, hot ? 1.08 : 1, 0.15);
  });
  return (
    <group position={[p.x, 0, p.z]}>
      <group
        ref={tower}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHot(true);
          onHover(d);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHot(false);
          onHover(null);
          document.body.style.cursor = "";
        }}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(d);
        }}
      >
        <mesh position={[0, h / 2, 0]}>
          <cylinderGeometry args={[0.42, 0.5, h, 6]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={dark ? (hot ? 0.9 : 0.45) : hot ? 0.35 : 0.12} roughness={0.35} metalness={0.2} transparent opacity={0.92} />
        </mesh>
        <mesh position={[0, h + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.42, 6]} />
          <meshBasicMaterial color={dark ? "#ffffff" : color} transparent opacity={dark ? 0.35 : 0.5} />
        </mesh>
      </group>
      <mesh ref={ring} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.62, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ feeders, links and flowing energy

interface FeederNode {
  f: FeederSummary;
  x: number;
  z: number;
  below: boolean;
}

interface Flow {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  t: number;
  speed: number;
  leakAt: number;
  leak: boolean;
  p: number;
  kind: "spoke" | "link";
}

function buildFlows(nodes: FeederNode[], maxIn: number): Flow[] {
  const out: Flow[] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of nodes) {
    const h = HUB[n.f.division];
    const count = flowCount(n, maxIn);
    const p = Math.min(0.75, n.f.commercialPct * 2.8);
    for (let k = 0; k < count; k++) out.push({ ax: h.x, az: h.z, bx: n.x, bz: n.z, t: rnd(), speed: 0.18 + rnd() * 0.22, leakAt: 0.3 + rnd() * 0.5, leak: rnd() < p, p, kind: "spoke" });
  }
  for (const [a, b] of LINKS)
    for (let k = 0; k < LINK_FLOWS; k++) {
      const fwd = k % 2 === 0;
      const A = HUB[fwd ? a : b];
      const B = HUB[fwd ? b : a];
      out.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, t: rnd(), speed: 0.08 + rnd() * 0.08, leakAt: 2, leak: false, p: 0, kind: "link" });
    }
  return out;
}
const LINK_FLOWS = 6;
const flowCount = (n: FeederNode, maxIn: number) => 2 + Math.round((n.f.inputMWh / maxIn) * 3);

function Network({ nodes, tok, dark, onHoverFeeder, onOpenFeeder }: { nodes: FeederNode[]; tok: Tok; dark: boolean; onHoverFeeder: (n: { node: FeederNode; x: number; y: number } | null) => void; onOpenFeeder: (n: FeederNode) => void }) {
  // static line geometry: feeder spokes + backbone links
  const { spokes, links } = useMemo(() => {
    const s: number[] = [];
    for (const n of nodes) {
      const h = HUB[n.f.division];
      s.push(h.x, 0.04, h.z, n.x, 0.04, n.z);
    }
    const l: number[] = [];
    for (const [a, b] of LINKS) l.push(HUB[a].x, 0.06, HUB[a].z, HUB[b].x, 0.06, HUB[b].z);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(s, 3));
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(l, 3));
    return { spokes: sg, links: lg };
  }, [nodes]);

  // feeder nodes (instanced)
  const nodeMesh = useRef<THREE.InstancedMesh>(null);
  const pulseMesh = useRef<THREE.InstancedMesh>(null);
  const belowNodes = useMemo(() => nodes.filter((n) => n.below), [nodes]);
  const maxIn = useMemo(() => Math.max(...nodes.map((n) => n.f.inputMWh), 1), [nodes]);
  useEffect(() => {
    const m = nodeMesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    nodes.forEach((n, i) => {
      const s = 0.07 + Math.sqrt(n.f.inputMWh / maxIn) * 0.13;
      o.position.set(n.x, s, n.z);
      o.scale.setScalar(s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(lossColor(n.f.atc, tok)));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [nodes, tok, maxIn]);

  // particles: simulation state lives in refs (mutated every frame, never during render)
  const flowTotal = useMemo(() => nodes.reduce((t, n) => t + flowCount(n, maxIn), 0) + LINKS.length * LINK_FLOWS, [nodes, maxIn]);
  const flows = useRef<Flow[]>([]);
  useEffect(() => {
    flows.current = buildFlows(nodes, maxIn);
  }, [nodes, maxIn]);
  const dots = useRef<THREE.InstancedMesh>(null);
  const tmp = useRef<{ o: THREE.Object3D; c: THREE.Color; sky: THREE.Color; ember: THREE.Color; navy: THREE.Color } | null>(null);
  useEffect(() => {
    tmp.current ??= { o: new THREE.Object3D(), c: new THREE.Color(), sky: new THREE.Color(), ember: new THREE.Color(), navy: new THREE.Color() };
    tmp.current.sky.set(tok.sky);
    tmp.current.ember.set(tok.ember);
    tmp.current.navy.set(dark ? "#c7d2ff" : tok.navy);
  }, [tok, dark]);

  useFrame(({ clock }, dt) => {
    const T = tmp.current;
    if (!T) return;
    const m = dots.current;
    if (m) {
      const { o, c } = T;
      const step = Math.min(dt, 0.05);
      flows.current.forEach((f, i) => {
        f.t += f.speed * step;
        if (f.t > 1) {
          f.t = 0;
          if (f.kind === "spoke") f.leak = Math.random() < f.p;
        }
        const x = f.ax + (f.bx - f.ax) * f.t;
        const z = f.az + (f.bz - f.az) * f.t;
        let y = f.kind === "link" ? 0.1 + Math.sin(f.t * Math.PI) * 0.35 : 0.08;
        let s = f.kind === "link" ? 0.05 : 0.035;
        if (f.leak && f.t > f.leakAt) {
          const k = (f.t - f.leakAt) / (1 - f.leakAt);
          y = 0.08 - k * 0.9;
          s *= 1 - k * 0.8;
          c.copy(T.ember);
        } else c.copy(f.kind === "link" ? T.navy : T.sky);
        o.position.set(x, y, z);
        o.scale.setScalar(Math.max(0.001, s));
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        m.setColorAt(i, c);
      });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    const pm = pulseMesh.current;
    if (pm) {
      const o = T.o;
      belowNodes.forEach((n, i) => {
        const s = 0.25 + ((clock.elapsedTime * 0.8 + i * 0.13) % 1) * 0.55;
        o.position.set(n.x, 0.03, n.z);
        o.rotation.set(-Math.PI / 2, 0, 0);
        o.scale.setScalar(s);
        o.updateMatrix();
        pm.setMatrixAt(i, o.matrix);
      });
      pm.instanceMatrix.needsUpdate = true;
      (pm.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(clock.elapsedTime * 3) * 0.2;
    }
  });

  const hover = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    document.body.style.cursor = "pointer";
    onHoverFeeder({ node: nodes[e.instanceId], x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
  };
  return (
    <group>
      <lineSegments geometry={spokes}>
        <lineBasicMaterial color={dark ? tok.sky : tok.navy} transparent opacity={dark ? 0.22 : 0.18} />
      </lineSegments>
      <lineSegments geometry={links}>
        <lineBasicMaterial color={dark ? "#c7d2ff" : tok.navy} transparent opacity={dark ? 0.45 : 0.35} />
      </lineSegments>
      <instancedMesh
        ref={nodeMesh}
        args={[undefined, undefined, nodes.length]}
        onPointerMove={hover}
        onPointerOut={() => {
          document.body.style.cursor = "";
          onHoverFeeder(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined) onOpenFeeder(nodes[e.instanceId]);
        }}
      >
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial emissive={dark ? "#ffffff" : "#000000"} emissiveIntensity={dark ? 0.08 : 0} roughness={0.4} toneMapped={false} />
      </instancedMesh>
      {belowNodes.length > 0 && (
        <instancedMesh ref={pulseMesh} args={[undefined, undefined, belowNodes.length]} raycast={() => null}>
          <ringGeometry args={[0.8, 1, 32]} />
          <meshBasicMaterial color={tok.ember} transparent opacity={0.6} depthWrite={false} side={THREE.DoubleSide} />
        </instancedMesh>
      )}
      <instancedMesh key={flowTotal} ref={dots} args={[undefined, undefined, flowTotal]} raycast={() => null}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ------------------------------------------------------------------ camera intro + gentle sway

/** Camera distance that fits the whole map in the current viewport. */
function fitPosition(aspect: number, fov: number): [number, number, number] {
  const v = THREE.MathUtils.degToRad(fov) / 2;
  const h = Math.atan(Math.tan(v) * aspect);
  // the tilted view foreshortens depth, so z needs less room than x
  const d = Math.max(EXTENT.hw / Math.tan(h), (EXTENT.hd * 0.8) / Math.tan(v)) * 1.22;
  // look down at ~48°
  return [0, d * 0.74, d * 0.67];
}

const INTRO_S = 2.8;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function Rig({ intro }: { intro: boolean }) {
  const { camera, size, controls } = useThree();
  const aspect = size.width / Math.max(1, size.height);
  // intro driven by wall-clock time (not frame count), so slow frames cannot stall it;
  // the camera follows the fit for the *current* aspect, so a resize mid-intro is fine
  const start = useRef<number | null>(null);
  const lastAspect = useRef(0);
  useFrame(() => {
    const now = performance.now() / 1000;
    start.current ??= now;
    const raw = intro ? Math.min(1, Math.max(0, (now - start.current - 0.15) / INTRO_S)) : 1;
    if (raw >= 1 && lastAspect.current === aspect) return; // user owns the camera now
    const k = easeInOut(raw);
    const [x, y, z] = fitPosition(aspect, (camera as THREE.PerspectiveCamera).fov);
    camera.position.set(x * k, y * (2.4 - 1.4 * k), z * k + 2 * (1 - k));
    camera.lookAt(0, 0, 0);
    (controls as unknown as { update?: () => void } | null)?.update?.();
    if (raw >= 1) lastAspect.current = aspect;
  });
  return null;
}

function Ground({ tok, dark }: { tok: Tok; dark: boolean }) {
  const grid = useMemo(() => {
    const g = new THREE.GridHelper(40, 40, tok.faint, tok.faint);
    const mat = g.material as THREE.LineBasicMaterial;
    mat.transparent = true;
    mat.opacity = dark ? 0.5 : 0.6;
    return g;
  }, [tok, dark]);
  return (
    <group>
      <primitive object={grid} position={[0, -0.01, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[16, 64]} />
        <meshBasicMaterial color={tok.surface} transparent opacity={dark ? 0.35 : 0.0} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ scene

export default function GridTwin({ divisions, feeders, active = true, height = 420 }: { divisions: Division[]; feeders: FeederSummary[]; active?: boolean; height?: number }) {
  const tok = useTokens();
  const theme = useTheme();
  const dark = theme === "dark";
  const router = useRouter();
  const [hoverDiv, setHoverDiv] = useState<Division | null>(null);
  const [hoverF, setHoverF] = useState<{ node: FeederNode; x: number; y: number } | null>(null);
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nodes = useMemo(() => {
    const ranks = feederRanks(feeders);
    return feeders.map((f) => {
      const [x, z] = feederXZ(f.division, ranks.get(f.code) ?? 0);
      return { f, x, z, below: f.be < f.expectedRange[0] };
    });
  }, [feeders]);
  const below = nodes.filter((n) => n.below).length;
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const labels: Label[] = useMemo(
    () =>
      tok
        ? divisions.map((d) => {
            const p = HUB[d.code];
            const color = lossColor(d.atc, tok);
            return {
              id: d.code,
              pos: [p.x, 0.35 + d.atc * 7 + 0.55, p.z] as [number, number, number],
              node: (
                <div className="whitespace-nowrap rounded-md border border-line bg-surface/85 px-1.5 py-0.5 text-center text-[11px] font-medium text-ink shadow-sm backdrop-blur">
                  {d.name}
                  <span className="ml-1 tnum" style={{ color }}>
                    {pct(d.atc, 0)}
                  </span>
                </div>
              ),
            };
          })
        : [],
    [divisions, tok],
  );

  return (
    <div className="relative w-full overflow-hidden" style={{ height }}>
      {tok && (
        <Canvas
          dpr={[1, 1.75]}
          frameloop={active && !reduced ? "always" : "demand"}
          camera={{ fov: 38, near: 0.1, far: 200, position: [0, 12.5, 14.5] }}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          onPointerMissed={() => {
            setHoverDiv(null);
            setHoverF(null);
          }}
          fallback={<div className="flex h-full items-center justify-center text-sm text-muted">3D view needs WebGL. The tables below have the same data.</div>}
        >
          <ambientLight intensity={dark ? 0.55 : 0.9} />
          <directionalLight position={[6, 12, 8]} intensity={dark ? 1.1 : 1.4} />
          <pointLight position={[0, 6, 0]} intensity={dark ? 30 : 10} distance={30} color={tok.sky} />
          <Rig intro={!reduced} />
          <LabelProjector layer={layer} />
          <Ground tok={tok} dark={dark} />
          <Network nodes={nodes} tok={tok} dark={dark} onHoverFeeder={setHoverF} onOpenFeeder={(n) => router.push(`/feeders?f=${n.f.code}`)} />
          {divisions.map((d) => (
            <Hub key={d.code} d={d} tok={tok} dark={dark} onHover={setHoverDiv} onOpen={(x) => router.push(`/feeders?division=${x.code}`)} />
          ))}
          <OrbitControls
            makeDefault
            enablePan={false}
            enableDamping
            dampingFactor={0.08}
            minDistance={9}
            maxDistance={48}
            minPolarAngle={0.25}
            maxPolarAngle={1.2}
            zoomSpeed={0.6}
            rotateSpeed={0.5}
          />
        </Canvas>
      )}
      <LabelLayer labels={labels} layer={setLayer} />
      {/* legend + live readout */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-surface/80 px-3 py-2 text-[11px] text-muted backdrop-blur">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky" /> energy flow
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-ember" /> leaking (commercial loss)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full border-2 border-ember" /> {below} below model range
        </span>
        <span>tower height = AT&C</span>
      </div>
      <div className="pointer-events-none absolute right-3 top-3 hidden text-right text-[11px] text-muted sm:block">drag to orbit · scroll to zoom · click to open</div>
      {hoverF && (
        <div
          className="pointer-events-none absolute z-20 w-56 rounded-xl border border-line bg-surface/95 p-2.5 text-[11.5px] shadow-xl backdrop-blur"
          style={{ left: hoverF.x, top: hoverF.y, transform: `translate(${hoverF.x > 520 ? "-105%" : "14px"}, -50%)` }}
        >
          <p className="font-mono text-[12px] font-semibold text-ink">{hoverF.node.f.code}</p>
          <p className="text-muted">
            {DIVISION_BY_CODE[hoverF.node.f.division].name} · {FEEDER_TYPE_LABEL[hoverF.node.f.type]} · {hoverF.node.f.lengthKm} km
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 tnum">
            <span className="text-muted">AT&C</span>
            <span className="text-right font-medium text-ink">{pct(hoverF.node.f.atc)}</span>
            <span className="text-muted">Commercial</span>
            <span className="text-right font-medium text-ink">{pct(hoverF.node.f.commercialPct)}</span>
            <span className="text-muted">Leakage / yr</span>
            <span className="text-right font-medium text-ink">{inr(hoverF.node.f.lossRs)}</span>
          </div>
          {hoverF.node.below ? <p className="mt-1.5 font-medium text-ember">Bills {pp(hoverF.node.f.gap)} below the model · click to open</p> : <p className="mt-1.5 text-muted">click to open</p>}
        </div>
      )}
      {hoverDiv && (
        <div className="pointer-events-none absolute left-3 top-3 w-60 rounded-xl border border-line bg-surface/90 p-3 text-[12px] shadow-xl backdrop-blur">
          <p className="text-[13px] font-semibold text-ink">{hoverDiv.name}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-y-0.5 tnum">
            <span className="text-muted">AT&C loss</span>
            <span className="text-right font-medium text-ink">{pct(hoverDiv.atc)}</span>
            <span className="text-muted">Billing eff.</span>
            <span className="text-right font-medium text-ink">{pct(hoverDiv.be)}</span>
            <span className="text-muted">Collection eff.</span>
            <span className="text-right font-medium text-ink">{pct(hoverDiv.ce)}</span>
            <span className="text-muted">Leakage / yr</span>
            <span className="text-right font-medium text-ink">{inr(hoverDiv.lossRs)}</span>
          </div>
          <p className="mt-1.5 text-muted">{hoverDiv.feeders} feeders · click to filter</p>
        </div>
      )}
    </div>
  );
}
