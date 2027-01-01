import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
const temp = mkdtempSync(join(tmpdir(), "gira-http-"));
const proc = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3107"],
  {
    env: { ...process.env, GIRA_DB: join(temp, "test.sqlite") },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
const exited = once(proc, "exit");
try {
  await Promise.race([
    new Promise((resolve) =>
      proc.stdout.on("data", (chunk) => {
        if (chunk.toString().includes("Ready")) resolve();
      }),
    ),
    exited.then(() => {
      throw Error("Cannot start on port 3107");
    }),
    sleep(30000, null, { ref: false }).then(() => {
      throw Error("Startup timeout");
    }),
  ]);
  await import("./http.mjs");
} finally {
  proc.kill();
  await exited;
  rmSync(temp, { recursive: true, force: true });
}
