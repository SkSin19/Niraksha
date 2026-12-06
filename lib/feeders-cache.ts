"use client";

import { useEffect, useState } from "react";
import type { FeederSummary } from "./types";
import { api } from "./use-api";

// One shared request for the feeder list (used by the 3D scenes and the command palette).
let cache: { at: number; p: Promise<FeederSummary[]> } | null = null;

export function loadFeeders(maxAgeMs = 60_000): Promise<FeederSummary[]> {
  if (!cache || Date.now() - cache.at > maxAgeMs) {
    const p = api<FeederSummary[]>("/api/feeders");
    cache = { at: Date.now(), p };
    p.catch(() => {
      cache = null;
    });
  }
  return cache.p;
}

export function useFeeders() {
  const [data, setData] = useState<FeederSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadFeeders()
      .then((d) => alive && setData(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return data;
}
