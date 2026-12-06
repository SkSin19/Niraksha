import { after } from "next/server";
import { body, handle } from "@/lib/server/api";
import { getState, retrain } from "@/lib/server/store";

export async function POST(req: Request) {
  const input = await body<{ officer?: string }>(req).catch(() => ({}) as { officer?: string });
  return handle(async () => {
    const st = await getState();
    if (!input.officer?.trim()) throw new Error("Officer name is required");
    if (st.status === "training") throw new Error("Already training");
    after(() => retrain(input.officer!).catch((e) => console.error("[niriksha] retrain failed", e)));
    return { started: true, nextVersion: st.models.version + 1 };
  }, 202);
}
