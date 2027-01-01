# Gira Booking

**Next.js App Router · TypeScript · SQLite · Node.js 24**

سامانهٔ آزمایشی رزرو نوبت برای گیرا مارکتینگ. هر بازهٔ یک‌ساعته دو جایگاه دارد. هر کاربر در هر بازه فقط یک رزرو فعال می‌تواند داشته باشد. لغو رزرو، همان جایگاه را آزاد می‌کند. برای اجرای محلی به حساب کاربری، کلید API یا سرویس دیتابیس جداگانه نیاز نیست.

## Technical review

| Area | Source |
| --- | --- |
| HTTP handlers | [GET and POST](src/app/api/bookings/route.ts) · [DELETE](src/app/api/bookings/%5Bid%5D/route.ts) · [Validation and HTTP errors](src/lib/api.ts) |
| Capacity and cancellation | [Schema, partial indexes and transactions](src/lib/store.ts) · [Tehran time slots](src/lib/schedule.ts) |
| Concurrent writes | [Test cases](tests/booking.test.mjs) · [Independent SQLite workers](tests/worker.mjs) |
| HTTP integration | [Test server](tests/integration.mjs) · [Requests and assertions](tests/http.mjs) |

![Persian booking calendar with two available seats per hour](docs/booking.png)

**Quick start** — Clone the repository and open a terminal next to `package.json`. The implementation uses SQLite. PostgreSQL is not implemented in this submission. All example identities are fictional.

## 1. Run and verify

Use **Node.js 24.x** with npm. Installation requires access to the npm registry or a populated local cache. The lockfile pins dependencies. No environment file is required.

```sh
node -v
npm ci
npm run check
npm run dev
```

- Open [the booking page](http://127.0.0.1:3000) and [the JSON endpoint](http://127.0.0.1:3000/api/bookings). Stop the server with Ctrl+C.
- For a quick UI review you can skip `npm run check`. For a production-mode review run `npm start` after a successful check, with the development server stopped.
- `npm run check` runs seven tests, ESLint, a production build with TypeScript checks, and an HTTP integration scenario. Keep port **3107** free for the temporary test server. Stop development before building in the same folder.
- On Windows, `npm.cmd` can replace `npm` in PowerShell. If a terminal reports `ERR_UNKNOWN_FILE_EXTENSION` for a TypeScript file, check `node -v` in that same terminal. The tests import TypeScript directly. Use Node 24.

## 2. What to try

Start with an empty hour on any displayed day. The left panel on desktop appears below the calendar on narrow screens.

| Step | Action | Expected result |
| --- | --- | --- |
| 1 | Select Sara and book | Seat 1 is occupied. One place remains. |
| 2 | Keep Sara selected | Repeat booking is disabled. A direct repeat POST returns 409 DUPLICATE. |
| 3 | Switch to Nima and book | Seat 2 is occupied. The hour remains selectable for inspection. |
| 4 | Switch to Ava | The UI shows full capacity. A direct POST returns 409 FULL. |
| 5 | Confirm cancellation of Sara’s booking | Nima keeps seat 2. Seat 1 becomes available. |
| 6 | Book as Ava | Ava gets seat 1 and a new UUID. Repeating Sara’s old DELETE cannot cancel Ava. |

**Schedule assumptions.** The review window covers the next seven Tehran calendar days, starting tomorrow. Each day has eight non-overlapping one-hour slots starting at 09:00 through 16:00. The final appointment ends at 17:00. The server determines today using `Asia/Tehran`. The API uses Gregorian date strings and Tehran wall-clock times. The UI displays the Persian calendar. The same person can book different slots.

**UI decisions.** The Persian interface uses right-to-left layout and locally bundled Vazirmatn. Text labels accompany capacity colors. The full state still permits cancellation. A confirmation dialog reduces accidental cancellations. The board refreshes after writes, on window focus and every ten seconds while visible. The server rechecks occupancy because another client may have changed it.

## 3. API contract

Base path: `/api/bookings`. No login is required in this local demonstration.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/api/bookings` | 200 · `{ days: string[], bookings: Booking[] }` for the current window, ordered by slot then seat |
| POST | `/api/bookings` | 201 · the assigned booking, including its UUID and seat |
| DELETE | `/api/bookings/{id}` | 204 · empty body, including repeated cancellation of a known ID |

**POST request** — Send `Content-Type: application/json`. The date below is illustrative. Substitute a day returned by GET. Use the exact format `YYYY-MM-DDTHH:mm`, without seconds, offset or Z suffix.

```json
{"userId":"sara","slot":"2027-01-03T11:00"}
```

**Example response (201)**

```json
{
  "id": "879b2056-e0c5-4f6f-8754-393d90939a52",
  "slot": "2027-01-03T11:00",
  "userId": "sara",
  "seat": 1
}
```

The request accepts exactly two fields. The server trims and lowercases `userId` before validating it against `^[a-z][a-z0-9_-]{1,31}$`. Clients cannot choose the seat or booking ID. An empty board has seven days and an empty bookings array.

### Reproducible API walkthrough

In a second terminal, run `node` and paste the following into the Node 24 REPL. Use a clean demo database. It selects a valid date dynamically and cancels the active bookings it creates. Cancelled rows remain in local history.

```js
await (async () => {
  const url = "http://127.0.0.1:3000/api/bookings";
  const board = await (await fetch(url)).json();
  const slot = board.days[0] + "T09:00";
  if (board.bookings.some(b => b.slot === slot)) throw Error("Choose an empty slot");
  async function request(method, userId, id) {
    const res = await fetch(id ? url + "/" + id : url, {
      method,
      ...(userId && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot, userId })
      })
    });
    const body = res.status === 204 ? null : await res.json();
    console.log(method, res.status, body);
    return body;
  }
  const a = await request("POST", "sara");       // 201
  await request("POST", " SARA ");             // 409 DUPLICATE
  const b = await request("POST", "nima");      // 201
  await request("POST", "ava");                // 409 FULL
  await request("DELETE", null, a.id);          // 204
  const c = await request("POST", "ava");       // 201
  await request("DELETE", null, a.id);          // 204, safe replay
  await request("GET");                        // Nima and Ava remain in this slot
  await request("DELETE", null, b.id);
  await request("DELETE", null, c.id);
})();
```

### Error responses

The application returns a stable JSON code, for example `{"error":"DUPLICATE"}`.

| HTTP | Error code | Meaning |
| --- | --- | --- |
| 400 | BAD_JSON | Malformed JSON |
| 404 | NOT_FOUND | Valid UUID with no matching booking |
| 409 | DUPLICATE | This user already holds an active reservation in the slot. Checked before FULL. |
| 409 | FULL | Both seats are assigned |
| 415 | JSON_REQUIRED | Missing or unsupported POST media type |
| 422 | INVALID_INPUT / INVALID_SLOT / INVALID_ID | Invalid fields, unsupported time or malformed UUID |
| 503 | BUSY | SQLite writer contention. Retry-After is 1 second. Refresh state before retrying. |
| 500 | INTERNAL | Unexpected failure. Internal details stay in server logs. |

## 4. Consistency and cancellation

**The critical case:** two users see one remaining place. A count followed by an independent insert would allow both to act on the same observation. The store uses a short synchronous transaction for each write.

1. `BEGIN IMMEDIATE` requests SQLite’s writer lock before the occupancy read. Competing writers wait subject to a 5,000 ms busy timeout.
2. The booking path validates the slot, checks active rows for the normalized identity, and selects the first free seat from 1 and 2.
3. The insert receives a new UUID. A successful commit precedes the success response. A failed operation rolls back and propagates the error.
4. Cancellation updates `cancelledAt` by immutable booking ID only if still active. A replay of the same DELETE succeeds without touching a replacement.

The database also enforces the following rules independently of the client.

| Constraint in [store.ts](src/lib/store.ts) | Guarantee |
| --- | --- |
| `seat INTEGER NOT NULL CHECK(seat IN (1,2))` | There are only two valid seat numbers. |
| Unique `(slot, seat)` where `cancelledAt IS NULL` | At most one active holder of each seat per slot. Combined with CHECK this caps occupancy at two. |
| Unique `(slot, userId)` where `cancelledAt IS NULL` | One active reservation per stored identity per slot. Cancelled rows no longer block rebooking. |

**Concurrent cancellation.** If a booking attempt acquires the lock before a cancellation, it can legitimately see a full slot. If cancellation commits first, a later attempt may take the released seat. There is no waiting list or guaranteed ordering. POST retries can return a conflict even when the original request succeeded. GET reconciles uncertain outcomes.

## 5. Verification and code map

| Command | Coverage |
| --- | --- |
| `npm test` | Seven Node test cases covering Tehran midnight, bad input, conflict priority, independent hours, DELETE replay, distinct writers, repeated identity and concurrent cancellation. |
| `npm run lint` | ESLint checks for the Next.js and TypeScript code. |
| `npm run build` | Production compilation and type checking. |
| `npm run test:http` | Requires a completed build. Starts a temporary server on 127.0.0.1:3107 with a separate database, runs requests, then shuts it down. |

The [worker test](tests/booking.test.mjs) coordinates independent SQLite connections with a shared start signal. Twelve different users compete for an empty slot. Expected outcome: **2 successes and 10 FULL conflicts**. Six workers using the same identity must yield one success. The cancellation test allows either valid commit order.

The [HTTP scenario](tests/http.mjs) checks the same capacity limit through real Next.js routes, duplicate precedence, replacement and replay. Use [the integration runner](tests/integration.mjs) through npm so the scenario runs against disposable data. [Verification.txt](Verification.txt) contains a previous run for reference. The commands above let reviewers reproduce it.

| File | Responsibility |
| --- | --- |
| [page.tsx](src/app/page.tsx) · [globals.css](src/app/globals.css) | Selection state, request feedback, cancellation dialog and responsive layout |
| [Collection route](src/app/api/bookings/route.ts) · [Item route](src/app/api/bookings/%5Bid%5D/route.ts) | GET, POST and DELETE handlers in the Node runtime |
| [api.ts](src/lib/api.ts) | Strict Zod validation, store lifetime and HTTP response mapping |
| [schedule.ts](src/lib/schedule.ts) | Tehran calendar window and canonical slot keys |
| [store.ts](src/lib/store.ts) | SQLite schema, transactions, seat allocation and cancellation |

## 6. Local scope and trade-offs

- The database defaults to `data/gira.sqlite` relative to the project root. The schema initializes on first use. Set `GIRA_DB` to a different writable file before starting for an isolated run. For example, in PowerShell use `$env:GIRA_DB = "data/review.sqlite"`. Use a fresh filename to start empty without deleting previous data.
- SQLite keeps this single-machine demonstration self-contained. One writer at a time and synchronous calls can delay unrelated requests. The write callback must stay synchronous. A deployment across multiple hosts would need shared durable storage and a separately tested concurrency strategy.
- A PostgreSQL port could preserve the partial unique indexes and seat check, serialize changes by locking a persistent slot row in a transaction, and rerun the race tests against PostgreSQL. This is a design option only.
- The shared demo allows choosing fictional identities and cancelling any listed booking. It has no authentication or ownership enforcement. Keep it on localhost and use synthetic data only. Public deployment would require authenticated identities, authorization, rate limits and a retention policy.

## 7. Submission and authorship

The candidate supplied the initial Next.js scaffold, ran the project locally, recorded the walkthrough and demonstrated a manual change to the booking button label in [page.tsx](src/app/page.tsx). The archived source retains the original label «ثبت نوبت». The separate personal recording shows the edit.

AI generated substantial parts of the implementation, including the booking API, SQLite transaction logic, UI, automated tests, setup scripts and documentation. AI also assisted with debugging and walkthrough preparation. Its use extended beyond review and debugging.

This review repository preserves the submitted application code and tests. Windows setup helpers, the screen recorder and video materials are outside this repository. The personal walkthrough was shared separately.
