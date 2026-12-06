import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/api";
import { energyAudit, getState } from "@/lib/server/store";

export async function GET(req: NextRequest) {
  return handle(async () => energyAudit(await getState(), req.nextUrl.searchParams.get("quarter") ?? undefined));
}
