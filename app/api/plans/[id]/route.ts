import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/api";
import { getState } from "@/lib/server/store";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const { id } = await ctx.params;
  return handle(async () => {
    const plan = (await getState()).plans.find((p) => p.id === id);
    if (!plan) throw new Error("Plan not found");
    return plan;
  });
}
