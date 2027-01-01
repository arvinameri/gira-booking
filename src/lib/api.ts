import { z } from "zod";
import { openStore, Problem } from "./store.ts";

const input = z.strictObject({
  slot: z.string(),
  userId: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_-]{1,31}$/),
});
export function api(
  action: (store: ReturnType<typeof openStore>) => unknown,
  status = 200,
) {
  try {
    const store = openStore(process.env.GIRA_DB || "data/gira.sqlite");
    try {
      const result = action(store);
      return status === 204
        ? new Response(null, { status })
        : Response.json(result, {
            status,
            headers: { "Cache-Control": "no-store" },
          });
    } finally {
      store.close();
    }
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof Error && "errcode" in e && e.errcode === 5)
      return Response.json(
        { error: "BUSY" },
        { status: 503, headers: { "Retry-After": "1" } },
      );
    console.error(e);
    return Response.json({ error: "INTERNAL" }, { status: 500 });
  }
}
export async function create(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return Response.json({ error: "JSON_REQUIRED" }, { status: 415 });
  let value;
  try {
    value = await request.json();
  } catch {
    return Response.json({ error: "BAD_JSON" }, { status: 400 });
  }
  const parsed = input.safeParse(value);
  if (!parsed.success)
    return Response.json({ error: "INVALID_INPUT" }, { status: 422 });
  return api((store) => store.book(parsed.data.slot, parsed.data.userId), 201);
}
export function cancel(id: string) {
  if (!z.uuid().safeParse(id).success)
    return Response.json({ error: "INVALID_ID" }, { status: 422 });
  return api((store) => store.cancel(id), 204);
}
