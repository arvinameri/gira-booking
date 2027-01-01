// Slots are local wall-clock labels in Asia/Tehran, never browser-local dates.
export const hours = Array.from({ length: 8 }, (_, i) => i + 9);
export const slotKey = (day: string, h: number) =>
  day + "T" + String(h).padStart(2, "0") + ":00";
export function schedule(now = new Date()) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tehran",
  }).format(now);
  return Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(today) + (i + 1) * 86400000).toISOString().slice(0, 10),
  );
}
export type Booking = {
  id: string;
  slot: string;
  userId: string;
  seat: number;
};
export type Board = { days: string[]; bookings: Booking[] };
