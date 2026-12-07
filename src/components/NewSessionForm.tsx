"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatTime, hourText, parseTime } from "@/lib/billing";
import { roundsFor } from "@/lib/scheduler";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card, Stepper, formatMinutes } from "./ui";

/** Session settings only. Who came is decided on the check-in screen that opens next. */
export function NewSessionForm() {
  const router = useRouter();
  const hasOtherSessions = useAppStore((s) => s.sessions.length > 0);
  const createSession = useAppStore((s) => s.createSession);

  const [name, setName] = useState(
    () => `ก๊วนแบด ${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`,
  );
  const [courts, setCourts] = useState(2);
  const [startTime, setStartTime] = useState("18:00");
  const [hours, setHours] = useState(3);
  const [minutesPerGame, setMinutesPerGame] = useState(15);
  const [roundsOverride, setRoundsOverride] = useState<number | null>(null);
  const [useGlobalHistory, setUseGlobalHistory] = useState(false);

  const durationMinutes = Math.round(hours * 60);
  const totalRounds = roundsOverride ?? roundsFor(durationMinutes, minutesPerGame);

  const submit = () => {
    const id = createSession({
      name,
      courts,
      minutesPerGame,
      durationMinutes,
      totalRounds,
      playerIds: [],
      useGlobalHistory,
      startTime,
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

        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-600">เริ่มกี่โมง</span>
          <span className="flex items-center gap-2">
            <select
              className="rounded-lg bg-white px-3 py-2 text-base tabular-nums ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none"
              value={parseTime(startTime)}
              onChange={(e) => setStartTime(formatTime(Number(e.target.value)))}
              aria-label="เวลาเริ่ม"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h * 60}>
                  {h} น.
                </option>
              ))}
            </select>
            <span className="text-sm text-slate-500">
              ถึง {hourText(parseTime(startTime) + durationMinutes)} น. · ใช้คิดค่าคอร์ทตามชั่วโมง
            </span>
          </span>
        </label>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <div className="text-sm font-medium text-slate-600">จำนวนคอร์ท</div>
            <Stepper label="คอร์ท" value={courts} onChange={setCourts} min={1} max={20} />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-medium text-slate-600">ตีกี่ชั่วโมง</div>
            <Stepper
              label="ชั่วโมง"
              value={hours}
              onChange={(v) => {
                setHours(v);
                setRoundsOverride(null);
              }}
              min={0.5}
              max={12}
              step={0.5}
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
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-pink-50 p-3 text-sm text-pink-900">
          <span>
            {formatMinutes(durationMinutes)} ชม. ÷ {minutesPerGame} นาที =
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
