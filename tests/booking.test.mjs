import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { create, api, cancel } from "../src/lib/api.ts";
import { schedule, slotKey } from "../src/lib/schedule.ts";

const dir = mkdtempSync(join(tmpdir(), "gira-"));
beforeEach(() => {
  process.env.GIRA_DB = join(dir, randomUUID());
});
after(() => rmSync(dir, { recursive: true, force: true }));
const slot = slotKey(schedule()[1], 10);
const post = (userId = "demo-a", time = slot) =>
  create(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot: time, userId }),
    }),
  );
const list = async () => (await api((db) => db.list()).json()).bookings;
test("Tehran midnight changes the seven-day window", () => {
  assert.equal(schedule(new Date("2026-12-31T20:29Z"))[0], "2027-01-01");
  assert.equal(schedule(new Date("2026-12-31T20:30Z"))[0], "2027-01-02");
});
test("reject malformed, non-JSON, invalid user and off-grid times", async () => {
  assert.equal((await create(new Request("http://localhost"))).status, 415);
  assert.equal(
    (
      await create(
        new Request("http://localhost", {
          method: "POST",
          body: "{",
          headers: { "Content-Type": "application/json" },
        }),
      )
    ).status,
    400,
  );
  assert.equal((await post(" ")).status, 422);
  assert.equal((await post("demo", slot.replace(":00", ":30"))).status, 422);
  assert.equal((await post("demo", "2000-01-01T09:00")).status, 422);
  assert.deepEqual(await list(), []);
});
test("duplicate takes priority over full, canonical identity and independent slots", async () => {
  assert.equal((await post()).status, 201);
  assert.equal((await post("demo-b")).status, 201);
  const duplicate = await post(" DEMO-A ");
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error, "DUPLICATE");
  const full = await post("demo-c");
  assert.equal(full.status, 409);
  assert.equal((await full.json()).error, "FULL");
  assert.equal((await post("demo-a", slotKey(schedule()[1], 11))).status, 201);
});
test("replaying DELETE never cancels the replacement", async () => {
  const { id } = await (await post()).json();
  assert.equal(cancel(id).status, 204);
  const next = await (await post()).json();
  assert.notEqual(next.id, id);
  assert.equal(cancel(id).status, 204);
  assert.deepEqual(await list(), [next]);
  assert.equal(cancel(randomUUID()).status, 404);
  assert.equal(cancel("x").status, 422);
});
async function race(jobs) {
  const gate = new Int32Array(new SharedArrayBuffer(4));
  let ready = 0;
  return Promise.all(
    jobs.map(
      (job) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL("./worker.mjs", import.meta.url), {
            workerData: { file: process.env.GIRA_DB, slot, gate, ...job },
          });
          let result;
          worker
            .on("error", reject)
            .on("message", (m) => {
              if (m === "ready") {
                if (++ready === jobs.length) {
                  Atomics.store(gate, 0, 1);
                  Atomics.notify(gate, 0);
                }
              } else result = m;
            })
            .on("exit", (code) =>
              code || !result
                ? reject(new Error("worker failed"))
                : resolve(result),
            );
        }),
    ),
  );
}
test("12 simultaneous distinct writers get exactly two seats", async () => {
  const results = await race(
    Array.from({ length: 12 }, (_, i) => ({ user: "u" + i })),
  );
  assert.equal(results.filter((x) => x === "ok").length, 2);
  assert.equal(results.filter((x) => x === "FULL").length, 10);
  assert.deepEqual(
    (await list()).map((x) => x.seat),
    [1, 2],
  );
});
test("same identity across connections wins once", async () => {
  assert.deepEqual((await race(Array(6).fill({ user: "same" }))).sort(), [
    ...Array(5).fill("DUPLICATE"),
    "ok",
  ]);
});
test("concurrent cancellations and new writes preserve the other booking", async () => {
  const { id } = await (await post()).json();
  await post("other");
  const results = await race([
    { id },
    { id },
    { user: "new1" },
    { user: "new2" },
  ]);
  assert.deepEqual(results.slice(0, 2), ["ok", "ok"]);
  assert.ok(results.every((x) => ["ok", "FULL"].includes(x)));
  const rows = await list();
  assert.ok(
    rows.some((x) => x.userId === "other") && !rows.some((x) => x.id === id),
  );
  assert.equal(rows.length, results.filter((x) => x === "ok").length - 1);
  assert.ok(rows.length <= 2);
});
