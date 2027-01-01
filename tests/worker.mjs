import { parentPort, workerData } from "node:worker_threads";
import { openStore } from "../src/lib/store.ts";
const { file, slot, user, id, gate } = workerData;
const db = openStore(file);
parentPort.postMessage("ready");
Atomics.wait(gate, 0, 0, 10000);
try {
  if (id) db.cancel(id);
  else db.book(slot, user);
  parentPort.postMessage("ok");
} catch (e) {
  parentPort.postMessage(e.message);
} finally {
  db.close();
}
