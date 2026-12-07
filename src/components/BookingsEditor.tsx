"use client";

import { hourText } from "@/lib/billing";
import { bookingWindow, courtsAt, spans } from "@/lib/courts";
import { randomId } from "@/lib/random";
import { formatTime, parseTime } from "@/lib/time";
import type { CourtBooking } from "@/lib/types";

const selectCls =
  "w-full min-w-0 rounded-lg bg-white px-1.5 py-2 text-base tabular-nums ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none";

/** Edit court bookings: each row is one court for a stretch of whole hours. */
export function BookingsEditor({
  bookings,
  onChange,
}: {
  bookings: CourtBooking[];
  onChange: (next: CourtBooking[]) => void;
}) {
  const rows = spans(bookings);
  const update = (i: number, patch: Partial<CourtBooking>) =>
    onChange(bookings.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  const add = () => {
    const last = rows[rows.length - 1];
    const used = new Set(bookings.map((b) => b.court));
    let court = 1;
    while (used.has(court)) court++;
    onChange([
      ...bookings,
      {
        id: randomId(),
        court,
        start: formatTime(last ? last.start : parseTime("18:00")),
        end: formatTime(last ? last.end : parseTime("21:00")),
      },
    ]);
  };

  const { start, end } = bookingWindow(bookings);
  const hours: { at: number; courts: number }[] = [];
  for (let t = start; t < end; t += 60) hours.push({ at: t, courts: courtsAt(bookings, t, Math.min(end, t + 60)).length });
  const maxCourt = Math.max(8, ...bookings.map((b) => b.court + 1));

  return (
    <div className="space-y-2">
      {bookings.map((b, i) => {
        const span = rows[i];
        return (
          <div
            key={b.id}
            className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_minmax(0,1fr)_2.25rem] items-center gap-1.5 rounded-lg bg-slate-50 p-1.5"
          >
            <select
              className={selectCls}
              value={b.court}
              onChange={(e) => update(i, { court: Number(e.target.value) })}
              aria-label="คอร์ทที่"
            >
              {Array.from({ length: maxCourt }, (_, c) => (
                <option key={c + 1} value={c + 1}>
                  คอร์ท {c + 1}
                </option>
              ))}
            </select>
            <select
              className={selectCls}
              value={parseTime(b.start)}
              onChange={(e) => {
                const s = Number(e.target.value);
                const len = span.end - span.start;
                update(i, { start: formatTime(s), end: formatTime(s + len) });
              }}
              aria-label="เริ่ม"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h * 60}>
                  {h}:00
                </option>
              ))}
            </select>
            <span className="text-slate-500">–</span>
            <select
              className={selectCls}
              value={span.end - span.start}
              onChange={(e) => update(i, { end: formatTime(span.start + Number(e.target.value)) })}
              aria-label="ถึง"
            >
              {Array.from({ length: 12 }, (_, k) => (k + 1) * 60).map((len) => (
                <option key={len} value={len}>
                  {hourText(span.start + len)}
                </option>
              ))}
            </select>
            {bookings.length > 1 && (
              <button
                type="button"
                className="h-9 w-9 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                onClick={() => onChange(bookings.filter((_, j) => j !== i))}
                aria-label="ลบคอร์ทนี้"
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={add}
        className="w-full rounded-lg py-2 text-sm font-medium text-sky-700 ring-1 ring-sky-300 ring-dashed hover:bg-sky-50"
      >
        + เพิ่มคอร์ท / จองเพิ่ม
      </button>
      {hours.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1" aria-label="จำนวนคอร์ทแต่ละชั่วโมง">
          {hours.map((h) => (
            <span
              key={h.at}
              className={`rounded-md px-2 py-1 text-xs tabular-nums ${
                h.courts > 0 ? "bg-sky-100 text-sky-900" : "bg-slate-100 text-slate-400"
              }`}
            >
              {hourText(h.at)}–{hourText(Math.min(end, h.at + 60))} · {h.courts} คอร์ท
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
