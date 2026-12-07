"use client";

import { useState } from "react";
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
    // Next number after the highest one booked; edit it if the venue's number differs.
    const court = Math.min(99, Math.max(0, ...bookings.map((b) => b.court)) + 1);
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

  return (
    <div className="space-y-2">
      {bookings.map((b, i) => {
        const span = rows[i];
        return (
          <div
            key={b.id}
            className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_minmax(0,1fr)_2.25rem] items-center gap-1.5 rounded-lg bg-slate-50 p-1.5"
          >
            <CourtNumber value={b.court} onChange={(court) => update(i, { court })} />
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

/** Court number as the venue labels it (1–99); typed freely, kept when left blank. */
function CourtNumber({ value, onChange }: { value: number; onChange: (court: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    // Changed from outside (e.g. another row added): show the new number.
    setLast(value);
    setDraft(String(value));
  }
  return (
    <label className="flex min-w-0 items-center rounded-lg bg-white ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-pink-500">
      <span className="pl-2 text-sm whitespace-nowrap text-slate-500">คอร์ท</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={99}
        className="w-full min-w-0 bg-transparent px-1.5 py-2 text-base font-semibold tabular-nums focus:outline-none"
        value={draft}
        aria-label="เลขคอร์ท"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Math.floor(Number(e.target.value));
          if (n >= 1 && n <= 99) {
            setLast(n);
            onChange(n);
          }
        }}
        onBlur={() => setDraft(String(value))}
      />
    </label>
  );
}
