"use client";

// Lightweight 3D labels without extra React roots: labels are ordinary DOM nodes in an
// overlay next to the <Canvas>; a projector inside the canvas moves them every frame.
// (drei's <Html> mounts a React root per label, which React 19 warns about on unmount.)

import { useFrame, useThree } from "@react-three/fiber";
import { type ReactNode, useRef } from "react";
import * as THREE from "three";

export interface Label {
  id: string;
  /** world position */
  pos: [number, number, number];
  node: ReactNode;
}

/** Overlay with one absolutely positioned node per label. Render it as a sibling of <Canvas>. */
export function LabelLayer({ labels, layer }: { labels: Label[]; layer: (el: HTMLDivElement | null) => void }) {
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {labels.map((l) => (
        <div key={l.id} data-x={l.pos[0]} data-y={l.pos[1]} data-z={l.pos[2]} className="absolute left-0 top-0 opacity-0 will-change-transform" style={{ transition: "opacity .3s" }}>
          <div className="-translate-x-1/2 -translate-y-1/2">{l.node}</div>
        </div>
      ))}
    </div>
  );
}

/** Put inside <Canvas>: projects every label in `layer` to screen space each frame. */
export function LabelProjector({ layer }: { layer: HTMLDivElement | null }) {
  const { camera, size } = useThree();
  const v = useRef(new THREE.Vector3());
  useFrame(() => {
    if (!layer) return;
    const vec = v.current;
    for (const el of Array.from(layer.children) as HTMLElement[]) {
      vec.set(Number(el.dataset.x), Number(el.dataset.y), Number(el.dataset.z)).project(camera);
      const visible = vec.z < 1 && Math.abs(vec.x) < 1.15 && Math.abs(vec.y) < 1.15;
      const x = ((vec.x + 1) / 2) * size.width;
      const y = ((1 - vec.y) / 2) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.style.opacity = visible ? "1" : "0";
    }
  });
  return null;
}
