import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/api";
import { allScores, getState } from "@/lib/server/store";

export async function GET(req: NextRequest) {
  return handle(async () => {
    const sp = req.nextUrl.searchParams;
    const division = sp.get("division") ?? "ALL";
    const feeder = sp.get("feeder");
    const cls = sp.get("class");
    const q = (sp.get("q") ?? "").trim().toUpperCase();
    const raw = Number(sp.get("limit") ?? 100);
    const limit = Number.isFinite(raw) && raw > 0 ? Math.min(500, Math.floor(raw)) : 100;
    const st = await getState();
    const all = allScores(st).filter(
      (s) =>
        (division === "ALL" || s.division === division) &&
        (!feeder || s.feeder === feeder) &&
        (!cls || s.topClass === cls) &&
        (!q || s.id.includes(q) || s.feeder.includes(q) || s.dt.includes(q)),
    );
    return { total: all.length, items: all.slice(0, limit) };
  });
}
