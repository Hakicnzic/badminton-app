"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { firstOpenRound, roundsFor } from "@/lib/scheduler";
import type { Session } from "@/lib/types";
import { useAppStore, usePlayerNames } from "@/store/useAppStore";
import { computeBill, formatTime, hourChoices, hourText } from "@/lib/billing";
import { sessionBookings } from "@/lib/courts";
import { BookingsEditor } from "./BookingsEditor";
import { ClockHint } from "./ClockHint";
import { LockedPairs } from "./LockedPairs";
import { Button, Card, Stepper, splitNames } from "./ui";

/** Check-ins, late arrivals, courts and replanning. */
export function PlayerPanel({ session, onPlanned }: { session: Session; onPlanned: () => void }) {
  const router = useRouter();
  const name = usePlayerNames();
  const players = useAppStore((s) => s.players);
  const addPlayer = useAppStore((s) => s.addPlayer);
  const checkIn = useAppStore((s) => s.checkIn);
  const checkOut = useAppStore((s) => s.checkOut);
  const setTimes = useAppStore((s) => s.setTimes);
  const setBookings = useAppStore((s) => s.setBookings);
  const setSittingOut = useAppStore((s) => s.setSittingOut);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setPlayedThrough = useAppStore((s) => s.setPlayedThrough);
  const deleteSession = useAppStore((s) => s.deleteSession);

  const [newNames, setNewNames] = useState("");
  const [playedThrough, setPlayedThroughChoice] = useState<string>("keep");

  const hasSchedule = session.rounds.length > 0;
  // Arrival hour as billed (arriving before the start counts as the start).
  const billedFrom = new Map(computeBill(session).people.map((p) => [p.playerId, p.from]));
  const arriveChoices = hourChoices(session).arrive;
  const sitting = new Set(session.participants.filter((p) => p.sittingOut).map((p) => p.playerId));
  const lockedWith = new Map<string, string>();
  for (const [a, b] of session.lockedPairs ?? []) {
    lockedWith.set(a, b);
    lockedWith.set(b, a);
  }
  // Everyone in this session first (in check-in order), then the rest of the roster.
  const inSession = new Set(session.participants.map((p) => p.playerId));
  const checkInList = [
    ...session.participants.map((p) => ({ id: p.playerId, here: p.active, joinedRound: p.joinedRound, left: !p.active })),
    ...players
      .filter((p) => !p.archived && !inSession.has(p.id))
      .map((p) => ({ id: p.id, here: false, joinedRound: 0, left: false })),
  ];
  const active = session.participants.filter((p) => p.active);
  const open = firstOpenRound(session.rounds);
  const playedGames = session.rounds.flatMap((r) => r.matches).filter((m) => m.played).length;
  const autoRounds = roundsFor(session.durationMinutes, session.minutesPerGame);

  const addLate = () => {
    for (const n of splitNames(newNames)) {
      const id = addPlayer(n);
      if (id) checkIn(session.id, id);
    }
    setNewNames("");
  };

  const doReplan = () => {
    if (playedThrough !== "keep") setPlayedThrough(session.id, Number(playedThrough));
    setPlayedThroughChoice("keep");
    onPlanned();
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-semibold">ใครมาแล้วบ้าง</h2>
          <span className="text-sm text-slate-500">เช็คอินแล้ว {active.length} คน</span>
        </div>
        <p className="text-xs text-slate-500">
          แตะชื่อเพื่อเช็คอิน (ลงชั่วโมงที่มาให้เอง แก้ได้ในช่อง “มา” · มาก่อนเวลาเริ่มนับเป็นเวลาเริ่ม) แตะอีกครั้งเมื่อกลับก่อน
          · กด “พัก” ถ้ายังอยู่แต่ขอพักไม่ลงเกม (ยังคิดชั่วโมงตามปกติ)
        </p>
        <ClockHint session={session} />

        {checkInList.length > 0 ? (
          <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-3">
            {checkInList.map(({ id, here, joinedRound, left }) => (
              <div
                key={id}
                className={`overflow-hidden rounded-lg text-sm transition ${
                  here && sitting.has(id)
                    ? "bg-amber-500 text-white shadow-sm"
                    : here
                      ? "bg-pink-600 text-white shadow-sm"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-pink-400"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={here}
                  onClick={() => (here ? checkOut(session.id, id) : checkIn(session.id, id))}
                  className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
                      here ? "bg-white text-pink-700" : "ring-1 ring-slate-300"
                    }`}
                  >
                    {here ? "✓" : ""}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{name(id)}</span>
                    {here && hasSchedule && joinedRound > 0 && (
                      <span className="block text-xs text-pink-100">เริ่มรอบ {joinedRound + 1}</span>
                    )}
                    {!here && left && <span className="block text-xs text-slate-400">กลับแล้ว</span>}
                    {here && sitting.has(id) && <span className="block text-xs text-amber-50">พักอยู่ ยังไม่กลับ</span>}
                    {lockedWith.get(id) && (
                      <span className={`block truncate text-xs ${here ? "text-pink-100" : "text-slate-400"}`}>
                        🔒 คู่กับ {name(lockedWith.get(id)!)}
                      </span>
                    )}
                  </span>
                </button>
                {here && (
                  <div className="flex items-center gap-1.5 border-t border-white/20 bg-black/10 px-2 py-1.5 text-xs">
                    <label className="flex min-w-0 flex-1 items-center gap-1">
                      มา
                      <select
                        className="min-w-0 flex-1 rounded-md bg-white px-1.5 py-1 text-sm text-slate-800 tabular-nums"
                        value={billedFrom.get(id) ?? arriveChoices[0]}
                        onChange={(e) => setTimes(session.id, id, { arrivedAt: formatTime(Number(e.target.value)) })}
                        aria-label={`ชั่วโมงที่มาของ ${name(id)}`}
                      >
                        {arriveChoices.map((m) => (
                          <option key={m} value={m}>
                            {hourText(m)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => setSittingOut(session.id, id, !sitting.has(id))}
                      className="shrink-0 rounded-md bg-white px-2 py-1 text-sm font-medium text-slate-700"
                    >
                      {sitting.has(id) ? "ตีต่อ" : "พัก"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">ยังไม่มีรายชื่อ พิมพ์ชื่อด้านล่างได้เลย</p>
        )}

        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none"
            placeholder="ชื่อใหม่ (คั่นหลายชื่อด้วย ,)"
            value={newNames}
            onChange={(e) => setNewNames(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLate()}
          />
          <Button onClick={addLate} disabled={!newNames.trim()}>
            เพิ่ม+เช็คอิน
          </Button>
        </div>

        {hasSchedule ? (
          <p className="text-xs text-slate-500">
            คนที่มาเพิ่มจะเริ่มลงได้ตั้งแต่รอบ {Math.min(open, session.rounds.length) + 1} (รอบแรกที่ยังไม่ติ๊กตีแล้ว)
          </p>
        ) : (
          <>
            <Button className="w-full py-3 text-base" onClick={onPlanned} disabled={active.length < 4}>
              {active.length < 4
                ? `เช็คอินอย่างน้อย 4 คน (ตอนนี้ ${active.length})`
                : `จัดคู่ ${active.length} คน · ${session.courts} คอร์ท · ${session.totalRounds} รอบ`}
            </Button>
            {active.length >= 4 && (
              <p className="text-center text-xs text-slate-500">
                ใช้ได้ {Math.min(session.courts, Math.floor(active.length / 4))} คอร์ท · พักรอบละ{" "}
                {active.length - Math.min(session.courts, Math.floor(active.length / 4)) * 4} คน
              </p>
            )}
          </>
        )}
      </Card>

      <LockedPairs session={session} />

      <Card className="space-y-4">
        <h2 className="font-semibold">คอร์ทที่จอง</h2>
        <p className="text-xs text-slate-500">
          จองคอร์ทเพิ่มหรือขยายเวลาได้ เช่น ตี 20:00–22:00 สองคอร์ท แล้วจองเพิ่มอีกคอร์ท 22:00–23:00 · แก้แล้วกด “จัดคู่ใหม่”
          เกมที่ตีแล้วหรือกำลังตีจะไม่เปลี่ยน
        </p>
        <BookingsEditor
          bookings={sessionBookings(session)}
          onChange={(next) => setBookings(session.id, next)}
        />
        <div className="flex flex-wrap gap-6">
          <div className="space-y-1">
            <div className="text-sm text-slate-600">จำนวนรอบทั้งหมด</div>
            <Stepper
              label="จำนวนรอบ"
              value={session.totalRounds}
              onChange={(v) => updateSettings(session.id, { totalRounds: v })}
              min={Math.max(1, open)}
              max={100}
            />
            {autoRounds !== session.totalRounds && (
              <div className="text-xs text-slate-500">
                ({session.durationMinutes / 60} ชม. ÷ {session.minutesPerGame} นาที = {autoRounds} รอบ)
              </div>
            )}
          </div>
        </div>
      </Card>

      {hasSchedule && (
      <Card className="space-y-3 ring-pink-300">
        <h2 className="font-semibold">จัดคู่ใหม่</h2>
        <p className="text-sm text-slate-600">
          เกมที่ติ๊ก “ตีแล้ว” ({playedGames} เกม) จะไม่เปลี่ยน และนับเป็นประวัติว่าใครคู่/เจอกับใครไปแล้ว
          ส่วนเกมที่เหลือจะจัดใหม่จากคนที่เช็คอินอยู่ตอนนี้
        </p>
        <label className="block space-y-1 text-sm">
          <span className="text-slate-600">เกมที่ตีไปแล้ว</span>
          <select
            className="w-full rounded-lg bg-white px-3 py-2 ring-1 ring-slate-300"
            value={playedThrough}
            onChange={(e) => setPlayedThroughChoice(e.target.value)}
          >
            <option value="keep">ตามที่ติ๊กไว้ในตาราง</option>
            <option value="-1">ยังไม่ได้ตีเลย</option>
            {session.rounds.map((r) => (
              <option key={r.index} value={r.index}>
                ตีจบถึงรอบ {r.index + 1}
              </option>
            ))}
          </select>
        </label>
        <Button className="w-full" onClick={doReplan} disabled={active.length < 4}>
          จัดคู่เกมที่เหลือใหม่
        </Button>
        {active.length < 4 && <p className="text-sm text-rose-600">ต้องเช็คอินอย่างน้อย 4 คน</p>}
      </Card>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">ตั้งค่าก๊วน</h2>
        <label className="block space-y-1 text-sm">
          <span className="text-slate-600">ชื่อก๊วน</span>
          <input
            className="w-full rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none"
            defaultValue={session.name}
            onBlur={(e) => e.target.value.trim() && updateSettings(session.id, { name: e.target.value.trim() })}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={session.useGlobalHistory}
            onChange={(e) => updateSettings(session.id, { useGlobalHistory: e.target.checked })}
          />
          นับประวัติจากก๊วนก่อน ๆ ด้วย
        </label>
        <Button
          variant="danger"
          onClick={() => {
            if (confirm(`ลบก๊วน “${session.name}”? ประวัติในก๊วนนี้จะหายไปด้วย`)) {
              deleteSession(session.id);
              router.push("/");
            }
          }}
        >
          ลบก๊วนนี้
        </Button>
      </Card>
    </div>
  );
}
