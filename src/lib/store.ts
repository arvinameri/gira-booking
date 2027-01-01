import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { hours, schedule, slotKey } from "./schedule.ts";
import type { Booking } from "./schedule.ts";

export class Problem extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

export function openStore(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS bookings(
        id TEXT PRIMARY KEY, slot TEXT NOT NULL, userId TEXT NOT NULL,
        seat INTEGER NOT NULL CHECK(seat IN (1,2)),
        createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, cancelledAt TEXT
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS live_user ON bookings(slot,userId) WHERE cancelledAt IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS live_seat ON bookings(slot,seat) WHERE cancelledAt IS NULL;
    `);
  } catch (error) {
    db.close();
    throw error;
  }

  // Acquire the writer lock BEFORE reading occupancy. No await inside a transaction.
  function write<T>(fn: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  return {
    close: () => db.close(),
    list() {
      const days = schedule();
      const bookings = db
        .prepare(
          `SELECT id,slot,userId,seat FROM bookings WHERE cancelledAt IS NULL
        AND slot BETWEEN ? AND ? ORDER BY slot,seat`,
        )
        .all(days[0], days[6] + "T23:59") as Booking[];
      return { days, bookings };
    },
    book(slot: string, userId: string) {
      return write(() => {
        if (
          !schedule().some((day) => hours.some((h) => slotKey(day, h) === slot))
        )
          throw new Problem(422, "INVALID_SLOT");
        const taken = db
          .prepare(
            "SELECT seat,userId FROM bookings WHERE slot=? AND cancelledAt IS NULL",
          )
          .all(slot);
        if (taken.some((row) => row.userId === userId))
          throw new Problem(409, "DUPLICATE");
        const seat = [1, 2].find((n) => !taken.some((row) => row.seat === n));
        if (!seat) throw new Problem(409, "FULL");
        const id = randomUUID();
        db.prepare(
          "INSERT INTO bookings(id,slot,userId,seat) VALUES(?,?,?,?)",
        ).run(id, slot, userId, seat);
        return { id, slot, userId, seat };
      });
    },
    cancel(id: string) {
      write(() => {
        if (!db.prepare("SELECT 1 FROM bookings WHERE id=?").get(id))
          throw new Problem(404, "NOT_FOUND");
        db.prepare(
          "UPDATE bookings SET cancelledAt=CURRENT_TIMESTAMP WHERE id=? AND cancelledAt IS NULL",
        ).run(id);
      });
    },
  };
}
