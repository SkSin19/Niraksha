// Scoring API: POST { consumerId } to score a known consumer, or POST a raw record
// with the consumer fields (feeder, category, sanctionedKW, meter, meterAge, kwh12, ...).
import { body, handle } from "@/lib/server/api";
import type { Consumer } from "@/lib/server/data";
import { scoreConsumer } from "@/lib/server/engine";
import { getState } from "@/lib/server/store";
import { CATEGORIES } from "@/lib/domain";

type Raw = Partial<Consumer> & { consumerId?: string };

export async function POST(req: Request) {
  const input = await body<Raw>(req).catch(() => ({}) as Raw);
  return handle(async () => {
    const st = await getState();
    if (input.consumerId) {
      const c = st.ds.consumers.find((x) => x.id === input.consumerId);
      if (!c) throw new Error(`Consumer ${input.consumerId} not found`);
      return scoreConsumer(st.models, st.ds, c);
    }
    const f = st.ds.feeders.find((x) => x.code === input.feeder);
    if (!f) throw new Error("feeder is required (a known masked feeder code) or pass consumerId");
    if (!input.category || !CATEGORIES.includes(input.category)) throw new Error(`category is required: one of ${CATEGORIES.join(", ")}`);
    const finite = (v: unknown, name: string, d: number, min = 0, max = 1e6) => {
      if (v === undefined || v === null || v === "") return d;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be a number between ${min} and ${max}`);
      return n;
    };
    if (input.meter !== undefined && !["EM", "STATIC", "SMART"].includes(input.meter)) throw new Error("meter must be one of EM, STATIC, SMART");
    if (input.kwh12 !== undefined && (!Array.isArray(input.kwh12) || input.kwh12.length !== 12)) throw new Error("kwh12 must be an array of 12 monthly kWh values");
    const kwh12 = Array.isArray(input.kwh12) ? input.kwh12.map((v, i) => finite(v, `kwh12[${i}]`, 0, 0, 1e6)) : new Array(12).fill(finite(input.avgKWh, "avgKWh", 100));
    const prior = kwh12.slice(0, 6).reduce((a, b) => a + b, 0);
    const recent = kwh12.slice(6).reduce((a, b) => a + b, 0);
    const c: Consumer = {
      id: "C-ADHOC",
      feeder: f.code,
      division: f.division,
      dt: input.dt ?? "DT-ADHOC",
      category: input.category,
      sanctionedKW: finite(input.sanctionedKW, "sanctionedKW", 2, 0.1, 5000),
      meter: input.meter ?? "STATIC",
      meterAge: finite(input.meterAge, "meterAge", 5, 0, 60),
      kwh12,
      avgKWh: Math.round(kwh12.reduce((a, b) => a + b, 0) / 12),
      drop: Math.max(0, 1 - recent / Math.max(1, prior)),
      zeroMonths: kwh12.filter((v) => v < 5).length,
      provisionalBills: finite(input.provisionalBills, "provisionalBills", 0, 0, 12),
      arrearsMonths: finite(input.arrearsMonths, "arrearsMonths", 0, 0, 120),
      dtPriorIrr: finite(input.dtPriorIrr, "dtPriorIrr", 0, 0, 500),
      monthsSinceInspected: null,
      _class: "NOIRR",
      _assessRs: 0,
      _assessKWh: 0,
    };
    return scoreConsumer(st.models, st.ds, c);
  });
}
