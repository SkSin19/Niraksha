import { handle } from "@/lib/server/api";
import { getState } from "@/lib/server/store";

export async function GET() {
  return handle(async () => (await getState()).audit);
}
