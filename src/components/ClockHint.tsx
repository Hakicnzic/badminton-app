"use client";

import { useEffect, useState } from "react";
import { arrivalHourNow, hourText, nowTime, sessionTimes } from "@/lib/billing";
import { parseTime } from "@/lib/time";
import type { Session } from "@/lib/types";

/** Shows the device's clock and the hour a check-in right now would be recorded as. */
export function ClockHint({ session }: { session: Session }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const clock = nowTime(now);
  const recorded = arrivalHourNow(session, now);
  const { start, end } = sessionTimes(session);
  const t = parseTime(clock);
  const day = (x: number) => (x < start - 6 * 60 ? x + 1440 : x);
  const early = day(t) < start - 60;
  const late = day(t) >= end;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
      <span>
        ตอนนี้ <span className="font-semibold tabular-nums">{hourText(t)}</span> (นาฬิกาเครื่องนี้)
      </span>
      <span className="text-sky-700">
        → เช็คอินตอนนี้ลงเป็น <span className="font-semibold tabular-nums">{hourText(parseTime(recorded))}</span>
        {early && ` (ยังไม่ถึงเวลาตี ${hourText(start)}–${hourText(end)} จึงนับตั้งแต่เริ่ม)`}
        {late && ` (เลยเวลาตี ${hourText(start)}–${hourText(end)} แล้ว จึงนับตั้งแต่เริ่ม แก้ได้ในช่อง “มา”)`}
      </span>
    </div>
  );
}
