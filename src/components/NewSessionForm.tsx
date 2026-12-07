"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { hourText } from "@/lib/billing";
import { bookingWindow, maxCourts } from "@/lib/courts";
import { formatTime } from "@/lib/time";
import type { CourtBooking } from "@/lib/types";
import { BookingsEditor } from "./BookingsEditor";
import { roundsFor } from "@/lib/scheduler";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card, Stepper } from "./ui";

/** Session settings only. Who came is decided on the check-in screen that opens next. */
export function NewSessionForm() {
  const router = useRouter();
  const hasOtherSessions = useAppStore((s) => s.sessions.length > 0);
  const createSession = useAppStore((s) => s.createSession);

  const [name, setName] = useState(
    () => `ก๊วนแบด ${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`,
  );
  const [bookings, setBookings] = useState<CourtBooking[]>(() => [
    { id: "c1", court: 1, start: "18:00", end: "21:00" },
    { id: "c2", court: 2, start: "18:00", end: "21:00" },
  ]);
  const [minutesPerGame, setMinutesPerGame] = useState(15);
  const [roundsOverride, setRoundsOverride] = useState<number | null>(null);
  const [useGlobalHistory, setUseGlobalHistory] = useState(false);

  const { start, end } = bookingWindow(bookings);
  const durationMinutes = end - start;
  const totalRounds = roundsOverride ?? roundsFor(durationMinutes, minutesPerGame);

  const submit = () => {
    const id = createSession({
      name,
      courts: maxCourts(bookings),
      minutesPerGame,
      durationMinutes,
      totalRounds,
      playerIds: [],
      useGlobalHistory,
      startTime: formatTime(start),
      bookings,
    });
    router.push(`/session/${id}`);
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-600">ชื่อก๊วน</span>
          <input
            className="w-full rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className="space-y-1">
          <div className="text-sm font-medium text-slate-600">คอร์ทที่จอง</div>
          <p className="text-xs text-slate-500">
            แต่ละคอร์ทตั้งเวลาแยกได้ เช่น คอร์ท 1 18:00–20:00 คอร์ท 2 19:00–21:00 · จองเพิ่มทีหลังได้ในแท็บเช็คอิน
          </p>
          <BookingsEditor
            bookings={bookings}
            onChange={(next) => {
              setBookings(next);
              setRoundsOverride(null);
            }}
          />
        </div>

        <div className="space-y-1">
          <div className="text-sm font-medium text-slate-600">นาทีต่อเกม</div>
          <Stepper
            label="นาทีต่อเกม"
            value={minutesPerGame}
            onChange={(v) => {
              setMinutesPerGame(v);
              setRoundsOverride(null);
            }}
            min={5}
            max={60}
            step={5}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-pink-50 p-3 text-sm text-pink-900">
          <span>
            {hourText(start)}–{hourText(end)} ({durationMinutes / 60} ชม.) ÷ {minutesPerGame} นาที =
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Stepper label="จำนวนรอบ" value={totalRounds} onChange={setRoundsOverride} min={1} max={100} />
            รอบ
          </span>
        </div>

        {hasOtherSessions && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={useGlobalHistory}
              onChange={(e) => setUseGlobalHistory(e.target.checked)}
            />
            <span>
              นับประวัติจากก๊วนก่อน ๆ ด้วย
              <span className="block text-slate-500">พยายามไม่ให้คู่กับคนที่เคยคู่ในครั้งก่อน (น้ำหนักครึ่งหนึ่ง)</span>
            </span>
          </label>
        )}
      </Card>

      <p className="text-sm text-slate-500">ขั้นต่อไป: เช็คอินว่าใครมาบ้าง แล้วกดจัดคู่</p>
      <Button className="w-full py-3 text-base" onClick={submit} disabled={totalRounds <= 0}>
        สร้างก๊วน แล้วไปเช็คอิน
      </Button>
    </div>
  );
}
