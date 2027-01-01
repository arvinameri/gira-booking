import { api, create } from "@/lib/api";
export const runtime = "nodejs";
export function GET() {
  return api((store) => store.list());
}
export const POST = create;
