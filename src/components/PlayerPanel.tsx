"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { firstOpenRound, roundsFor } from "@/lib/scheduler";
import type { Session } from "@/lib/types";
import { useAppStore, usePlayerNames } from "@/store/useAppStore";
import { Button, Card, Stepper, splitNames } from "./ui";

/** Check-ins, late arrivals, courts and replanning. */
export function PlayerPanel({ session }: { session: Session }) {
  const router = useRouter();
  const name = usePlayerNames();
  const players = useAppStore((s) => s.players);
  const addPlayer = useAppStore((s) => s.addPlayer);
  const checkIn = useAppStore((s) => s.checkIn);
  const checkOut = useAppStore((s) => s.checkOut);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setPlayedThrough = useAppStore((s) => s.setPlayedThrough);
  const replan = useAppStore((s) => s.replan);
  const deleteSession = useAppStore((s) => s.deleteSession);

  const [newNames, setNewNames] = useState("");
  const [playedThrough, setPlayedThroughChoice] = useState<string>("keep");
  const [done, setDone] = useState("");

  const inSession = new Set(session.participants.map((p) => p.playerId));
  const others = players.filter((p) => !p.archived && !inSession.has(p.id));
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
    replan(session.id);
    setPlayedThroughChoice("keep");
    setDone("จัดคู่ใหม่แล้ว ดูได้ที่แท็บ “ตารางคู่”");
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">ผู้เล่นในก๊วน</h2>
          <span className="text-sm text-slate-500">เช็คอินอยู่ {active.length} คน</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {session.participants.map((p) => (
            <li key={p.playerId} className="flex items-center justify-between gap-2 py-2">
              <div>
                <span className={p.active ? "font-medium" : "text-slate-400 line-through"}>{name(p.playerId)}</span>
                {p.joinedRound > 0 && (
                  <span className="ml-2 text-xs text-slate-500">มาเริ่มรอบ {p.joinedRound + 1}</span>
                )}
              </div>
              {p.active ? (
                <Button variant="secondary" onClick={() => checkOut(session.id, p.playerId)}>
                  กลับก่อน
                </Button>
              ) : (
                <Button onClick={() => checkIn(session.id, p.playerId)}>เช็คอินอีกครั้ง</Button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">คนมาเพิ่ม / มาสาย</h2>
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            placeholder="พิมพ์ชื่อ (คั่นหลายชื่อด้วย ,)"
            value={newNames}
            onChange={(e) => setNewNames(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLate()}
          />
          <Button onClick={addLate} disabled={!newNames.trim()}>
            เช็คอิน
          </Button>
        </div>
        {others.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {others.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => checkIn(session.id, p.id)}
                className="rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-emerald-100"
              >
                + {p.name}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500">
          คนที่มาใหม่จะเริ่มลงได้ตั้งแต่รอบ {Math.min(open, session.rounds.length) + 1} (รอบแรกที่ยังไม่ติ๊กตีแล้ว)
        </p>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">คอร์ทและเวลา</h2>
        <div className="flex flex-wrap gap-6">
          <div className="space-y-1">
            <div className="text-sm text-slate-600">จำนวนคอร์ท</div>
            <Stepper
              label="คอร์ท"
              value={session.courts}
              onChange={(v) => updateSettings(session.id, { courts: v })}
              min={1}
              max={20}
            />
          </div>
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

      <Card className="space-y-3 ring-emerald-300">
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
        {done && <p className="text-sm text-emerald-700">{done}</p>}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">ตั้งค่าก๊วน</h2>
        <label className="block space-y-1 text-sm">
          <span className="text-slate-600">ชื่อก๊วน</span>
          <input
            className="w-full rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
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
