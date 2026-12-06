import { connection, type NextRequest } from "next/server";
import { DIVISION_BY_CODE } from "@/lib/domain";
import { energyAudit, getState } from "@/lib/server/store";

export async function GET(req: NextRequest) {
  await connection();
  const a = energyAudit(await getState(), req.nextUrl.searchParams.get("quarter") ?? undefined);
  const head = ["Level", "Code", "Name", "Division", "Input (MU)", "Billed (MU)", "T&D loss %", "Billed (Rs cr)", "Collected (Rs cr)", "Collection eff %", "AT&C loss %", "Band"];
  const pct = (v: number) => (v * 100).toFixed(2);
  const line = (level: string, r: (typeof a)["discom"]) =>
    [level, r.key.replace(/^[FD]:/, ""), r.name, r.division ? DIVISION_BY_CODE[r.division].name : "", r.inputMU.toFixed(3), r.billedMU.toFixed(3), pct(r.tdLoss), r.billedCr.toFixed(3), r.collectedCr.toFixed(3), pct(r.ce), pct(r.atc), r.band]
      .map((v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v))
      .join(",");
  const rows = [head.join(","), line("DISCOM", a.discom), ...a.divisions.map((r) => line("DIVISION", r)), ...a.feeders.map((r) => line("FEEDER", r))];
  return new Response(rows.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="niriksha-energy-audit-${a.quarter.replace(/\s+/g, "_")}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
