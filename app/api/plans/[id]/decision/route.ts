import type { NextRequest } from "next/server";
import { body, handle } from "@/lib/server/api";
import { decide, type DecisionRequest, getState } from "@/lib/server/store";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/plans/[id]/decision">) {
  const { id } = await ctx.params;
  const input = await body<DecisionRequest>(req).catch(() => ({}) as DecisionRequest);
  return handle(async () => decide(await getState(), id, input));
}
