"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  Clock3,
  Globe2,
  Check,
  RefreshCw,
  Users,
  UserRound,
  ArrowLeft,
  Code2,
  X,
} from "lucide-react";
import { hours, slotKey, type Board, type Booking } from "@/lib/schedule";

const people = [
  ["sara", "سارا"],
  ["nima", "نیما"],
  ["ava", "آوا"],
  ["rad", "راد"],
];
const fa = (n: number) => String(n).replace(/\d/g, (c) => "۰۱۲۳۴۵۶۷۸۹"[+c]);
const time = (h: number) => fa(h).padStart(2, "۰") + ":۰۰";
const date = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day).toLocaleDateString("fa-IR", { ...options, timeZone: "UTC" });
const errors: Record<string, string> = {
  DUPLICATE: "این کاربر قبلاً همین ساعت را رزرو کرده است.",
  FULL: "ظرفیت این ساعت تکمیل شد.",
  BUSY: "سامانه مشغول است. دوباره تلاش کنید.",
  INVALID_SLOT: "زمان انتخابی دیگر معتبر نیست.",
};
const endpoint = "/api/bookings";
export default function Home() {
  const [data, setData] = useState<Board>(),
    [selected, setDay] = useState(""),
    [hour, setHour] = useState(10),
    [user, setUser] = useState("sara");
  const [offline, setOffline] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [target, setTarget] = useState<Booking>();
  const seq = useRef(0),
    modal = useRef<HTMLDialogElement>(null);
  const reload = useCallback(async () => {
    const ticket = ++seq.current;
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error();
      const board: Board = await response.json();
      if (ticket === seq.current) {
        setData(board);
        setOffline(false);
      }
    } catch {
      if (ticket === seq.current) setOffline(true);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(reload, 0);
    const id = setInterval(() => {
      if (!document.hidden) void reload();
    }, 10000);
    window.addEventListener("focus", reload);
    return () => {
      clearTimeout(timer);
      clearInterval(id);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);
  const day = data?.days.includes(selected) ? selected : data?.days[0] || "";
  const rows = (h: number) =>
    data?.bookings.filter((b) => b.slot === slotKey(day, h)) || [];
  const active = rows(hour),
    duplicate = active.some((b) => b.userId === user),
    full = active.length === 2;
  async function submit(id?: string) {
    setBusy(true);
    setMsg("");
    try {
      const response = await fetch(
        id ? endpoint + "/" + id : endpoint,
        id
          ? { method: "DELETE" }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId: user, slot: slotKey(day, hour) }),
            },
      );
      if (response.ok) setMsg(id ? "نوبت لغو شد." : "نوبت با موفقیت ثبت شد.");
      else
        setMsg(
          errors[(await response.json()).error] ||
            "درخواست انجام نشد. دوباره تلاش کنید.",
        );
    } catch {
      setMsg("وضعیت درخواست نامشخص است. فهرست را بررسی کنید.");
    } finally {
      await reload();
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <nav>
          <strong>
            <CalendarCheck2 />
            گیرا
          </strong>
          <span>سامانه نوبت‌دهی</span>
          <a href={endpoint} target="_blank" rel="noopener">
            <Code2 size={18} />
            نمایش API
          </a>
        </nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <small>
              <i /> محیط آزمایشی
            </small>
            <h1>رزرو نوبت</h1>
            <p>یک روز و ساعت انتخاب کنید. هر نوبت یک ساعت و برای دو نفر است.</p>
          </div>
        </section>
        {offline && (
          <p role="alert">
            ارتباط با سرور برقرار نشد.{" "}
            <button onClick={reload}>تلاش دوباره</button>
          </p>
        )}
        {!day && !offline && <p role="status">در حال دریافت نوبت‌ها…</p>}
        {day && (
          <div className="columns">
            <section className="planner">
              <div className="heading">
                <h2>
                  <CalendarDays />
                  انتخاب روز
                </h2>
                <span>{date(day, { month: "long", year: "numeric" })}</span>
              </div>
              <div className="days">
                {data?.days.map((d) => (
                  <button
                    key={d}
                    disabled={busy}
                    aria-pressed={day === d}
                    aria-label={date(d, { dateStyle: "full" })}
                    onClick={() => {
                      setDay(d);
                      setMsg("");
                    }}
                  >
                    {date(d, { weekday: "short" })}
                    <b>{date(d, { day: "numeric" })}</b>
                  </button>
                ))}
              </div>
              <div className="heading">
                <h2>
                  <Clock3 />
                  انتخاب ساعت
                </h2>
                <span>
                  <Globe2 size={15} />
                  به وقت تهران
                </span>
              </div>
              <div className="hours">
                {hours.map((h) => {
                  const n = 2 - rows(h).length;
                  return (
                    <button
                      key={h}
                      disabled={busy}
                      aria-pressed={h === hour}
                      onClick={() => {
                        setHour(h);
                        setMsg("");
                      }}
                    >
                      <b dir="ltr">{time(h)}</b>
                      <span className={"free" + n}>
                        <i />
                        {n ? fa(n) + " جای خالی" : "تکمیل ظرفیت"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="summary">
              <div className="heading">
                <h2>جزئیات نوبت</h2>
                <button aria-label="به‌روزرسانی" onClick={reload}>
                  <RefreshCw size={17} />
                </button>
              </div>
              <div className="ticket">
                <b>
                  {date(day, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                </b>
                <b dir="ltr">
                  {time(hour)} – {time(hour + 1)}
                </b>
              </div>
              <label htmlFor="person">
                <UserRound size={18} />
                کاربر آزمایشی
              </label>
              <select
                disabled={busy}
                value={user}
                id="person"
                onChange={(e) => {
                  setUser(e.target.value);
                  setMsg("");
                }}
              >
                {people.map(([id, name]) => (
                  <option value={id} key={id}>
                    {name} ({id})
                  </option>
                ))}
              </select>
              <button
                className="primary"
                disabled={busy || duplicate || full || offline}
                onClick={() => submit()}
              >
                {busy
                  ? "در حال پردازش…"
                  : duplicate
                    ? "قبلاً رزرو کرده‌اید"
                    : full
                      ? "ظرفیت تکمیل است"
                      : "ثبت نوبت"}
                {duplicate ? <Check size={19} /> : <ArrowLeft size={19} />}
              </button>
              <div role="status">{msg}</div>
              <label>
                <Users size={18} />
                رزروهای این ساعت ({fa(active.length)} از ۲)
              </label>
              {[1, 2].map((seat) => {
                const row = active.find((b) => b.seat === seat);
                return (
                  <div className="seat" key={seat}>
                    <em>{fa(seat)}</em>
                    {row ? (
                      <>
                        <bdi>
                          {people.find(([id]) => id === row.userId)?.[1] ||
                            row.userId}
                        </bdi>
                        <button
                          disabled={busy}
                          onClick={() => {
                            setTarget(row);
                            modal.current?.showModal();
                          }}
                        >
                          لغو نوبت
                        </button>
                      </>
                    ) : (
                      "جای خالی"
                    )}
                  </div>
                );
              })}
            </section>
          </div>
        )}
        <footer>
          تمام اطلاعات این نسخه ساختگی است.<span dir="ltr">GIRA / 01</span>
        </footer>
      </main>
      <dialog ref={modal}>
        <h2>این نوبت لغو شود؟</h2>
        <p>
          جایگاه <bdi>{target?.userId}</bdi> برای ساعت {time(hour)} آزاد می‌شود.
        </p>
        <div className="heading">
          <button onClick={() => modal.current?.close()}>
            <X size={17} />
            بازگشت
          </button>
          <button
            className="danger"
            onClick={() => {
              modal.current?.close();
              void submit(target!.id);
            }}
          >
            تأیید لغو
          </button>
        </div>
      </dialog>
    </>
  );
}
