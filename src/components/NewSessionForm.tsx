"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { roundsFor } from "@/lib/scheduler";
import type { PlayerId } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";
import { Button, Card, Stepper, formatMinutes, splitNames } from "./ui";

export function NewSessionForm() {
  const router = useRouter();
  const players = useAppStore((s) => s.players);
  const hasOtherSessions = useAppStore((s) => s.sessions.length > 0);
  const addPlayer = useAppStore((s) => s.addPlayer);
  const createSession = useAppStore((s) => s.createSession);

  const [name, setName] = useState(
    () => `ก๊วนแบด ${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`,
  );
  const [courts, setCourts] = useState(2);
  const [hours, setHours] = useState(3);
  const [minutesPerGame, setMinutesPerGame] = useState(15);
  const [roundsOverride, setRoundsOverride] = useState<number | null>(null);
  const [selected, setSelected] = useState<PlayerId[]>([]);
  const [newNames, setNewNames] = useState("");
  const [useGlobalHistory, setUseGlobalHistory] = useState(false);

  const durationMinutes = Math.round(hours * 60);
  const autoRounds = roundsFor(durationMinutes, minutesPerGame);
  const totalRounds = roundsOverride ?? autoRounds;
  const usableCourts = Math.min(courts, Math.floor(selected.length / 4));
  const restingPerRound = selected.length - usableCourts * 4;

  const toggle = (id: PlayerId) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const addNames = () => {
    const ids = splitNames(newNames)
      .map((n) => addPlayer(n))
      .filter((x): x is string => !!x);
    setSelected((cur) => [...cur, ...ids.filter((id) => !cur.includes(id))]);
    setNewNames("");
  };

  const roster = players.filter((p) => !p.archived || selected.includes(p.id));
  const canCreate = selected.length >= 4 && totalRounds > 0 && courts > 0;

  const submit = () => {
    const id = createSession({
      name,
      courts,
      minutesPerGame,
      durationMinutes,
      totalRounds,
      playerIds: selected,
      useGlobalHistory,
    });
    router.push(`/session/${id}`);
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-600">ชื่อก๊วน</span>
          <input
            className="w-full rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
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

        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          <span>
            {formatMinutes(durationMinutes)} ชม. ÷ {minutesPerGame} นาที =
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Stepper label="จำนวนรอบ" value={totalRounds} onChange={setRoundsOverride} min={1} max={100} />
            รอบ
          </span>
        </div>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">ใครมาบ้าง</h2>
          <span className="text-sm text-slate-500">เลือกแล้ว {selected.length} คน</span>
        </div>

        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-lg px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            placeholder="พิมพ์ชื่อใหม่ (คั่นหลายชื่อด้วย ,)"
            value={newNames}
            onChange={(e) => setNewNames(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addNames()}
          />
          <Button onClick={addNames} disabled={!newNames.trim()}>
            เพิ่ม
          </Button>
        </div>

        {roster.length > 0 ? (
          <>
            <div className="flex flex-wrap gap-2">
              {roster.map((p) => {
                const on = selected.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(p.id)}
                    className={`rounded-full px-3 py-1.5 text-sm transition ${
                      on ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {on ? "✓ " : ""}
                    {p.name}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-3 text-sm">
              <button
                type="button"
                className="text-emerald-700 underline"
                onClick={() => setSelected(roster.filter((p) => !p.archived).map((p) => p.id))}
              >
                เลือกทั้งหมด
              </button>
              <button type="button" className="text-slate-500 underline" onClick={() => setSelected([])}>
                ล้าง
              </button>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500">ยังไม่มีรายชื่อ พิมพ์ชื่อเพื่อนด้านบนได้เลย</p>
        )}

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

      <div className="space-y-2">
        {selected.length > 0 && selected.length < 4 && (
          <p className="text-sm text-rose-600">ต้องมีอย่างน้อย 4 คนถึงจะตีคู่ได้</p>
        )}
        {selected.length >= 4 && (
          <p className="text-sm text-slate-600">
            ใช้ได้ {usableCourts} คอร์ท
            {usableCourts < courts && ` (คนไม่พอสำหรับ ${courts} คอร์ท)`} · พักรอบละ {restingPerRound} คน
          </p>
        )}
        <Button className="w-full py-3 text-base" onClick={submit} disabled={!canCreate}>
          จัดคู่ทั้งหมด {totalRounds} รอบ
        </Button>
      </div>
    </div>
  );
}
