// Run only on a disposable, isolated server: this creates and cancels real demo rows.
import assert from "node:assert/strict";
const url = "http://127.0.0.1:3107/api/bookings";
const read = async () => (await fetch(url)).json();
const board = await read();
assert.equal(board.bookings.length, 0, "Use a clean test DB");
const slot = board.days[0] + "T09:00";
async function post(userId) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, slot }),
  });
  return { status: r.status, ...(await r.json()) };
}
const results = await Promise.all(
  Array.from({ length: 12 }, (_, i) => post("demo" + i)),
);
const winners = results.filter((r) => r.status === 201);
assert.equal(winners.length, 2);
assert.equal(
  results.filter((r) => r.status === 409 && r.error === "FULL").length,
  10,
);
console.log("12 concurrent POST   |   2 x 201 CREATED   |   10 x 409 FULL");
const dup = await post(winners[0].userId);
assert.equal(dup.status, 409);
assert.equal(dup.error, "DUPLICATE");
console.log("Repeat user          |   409 DUPLICATE");
const remove = async (id) =>
  assert.equal((await fetch(url + "/" + id, { method: "DELETE" })).status, 204);
await remove(winners[0].id);
assert.equal((await post("replacement")).status, 201);
await remove(winners[0].id);
const current = await read();
assert.equal(current.bookings.length, 2);
assert.ok(current.bookings.some((b) => b.userId === "replacement"));
console.log("DELETE + POST        |   204   ->   201 CREATED");
console.log("Replay DELETE        |   204   |   2 seats still occupied");
await Promise.all(current.bookings.map((b) => remove(b.id)));
assert.equal((await read()).bookings.length, 0);
