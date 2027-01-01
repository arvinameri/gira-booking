import { cancel } from "@/lib/api";
export const runtime = "nodejs";
export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return cancel((await params).id);
}
