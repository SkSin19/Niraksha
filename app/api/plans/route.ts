import type { NextRequest } from "next/server";
import { body, handle } from "@/lib/server/api";
import { createPlan, getState, type PlanRequest } from "@/lib/server/store";

/** GET /api/plans — summaries; GET /api/plans?full=1 — full plans with every visit. */
export async function GET(req: NextRequest) {
  const full = req.nextUrl.searchParams.get("full") === "1";
  return handle(async () => {
    const plans = (await getState()).plans;
    if (full) return plans.slice(0, 10);
    return plans.map((p) => ({ ...p, packs: p.packs.map((k) => ({ ...k, items: [], visits: k.items.filter((i) => !i.removed).length })) }));
  });
}

export async function POST(req: Request) {
  const input = await body<PlanRequest>(req).catch(() => ({}) as PlanRequest);
  return handle(async () => {
    if (!input.officer?.trim()) throw new Error("Officer name is required");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "")) throw new Error("date (YYYY-MM-DD) is required");
    return createPlan(await getState(), {
      date: input.date,
      division: input.division || "ALL",
      teams: Number(input.teams ?? 6),
      visitsPerTeam: Number(input.visitsPerTeam ?? 8),
      exploreShare: Number(input.exploreShare ?? 0.1),
      objective: input.objective === "KWH" ? "KWH" : "RS",
      officer: input.officer,
    });
  }, 201);
}
