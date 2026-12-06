import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/api";
import { feederDetail } from "@/lib/server/engine";
import { allFeeders, allScores, getState } from "@/lib/server/store";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/feeders/[code]">) {
  const { code } = await ctx.params;
  return handle(async () => {
    const st = await getState();
    const summary = allFeeders(st).find((f) => f.code === code);
    const detail = feederDetail(st.ds, st.models, code);
    if (!summary || !detail) throw new Error(`Feeder ${code} not found`);
    const topCandidates = allScores(st).filter((s) => s.feeder === code).slice(0, 10);
    return { summary, ...detail, topCandidates };
  });
}
