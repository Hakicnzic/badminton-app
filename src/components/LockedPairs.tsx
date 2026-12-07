"use client";

import { useState } from "react";
import type { PlayerId, Session } from "@/lib/types";
import { useAppStore, usePlayerNames } from "@/store/useAppStore";
import { Button, Card } from "./ui";

/** Fixed partners: pick two names to lock them as a team; unlock any time. */
export function LockedPairs({ session }: { session: Session }) {
  const name = usePlayerNames();
  const lockPair = useAppStore((s) => s.lockPair);
  const unlockPair = useAppStore((s) => s.unlockPair);
  const [picked, setPicked] = useState<PlayerId[]>([]);

  const pairs = session.lockedPairs ?? [];
  const lockedIds = new Set(pairs.flat());
  const candidates = session.participants.filter((p) => !lockedIds.has(p.playerId));

  const toggle = (id: PlayerId) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 2 ? [...cur, id] : [cur[1], id]));

  const lock = () => {
    if (picked.length !== 2) return;
    lockPair(session.id, picked[0], picked[1]);
    setPicked([]);
  };

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-semibold">ล็อคคู่</h2>
        <p className="text-xs text-slate-500">
          คู่ที่ล็อคจะอยู่ทีมเดียวกันทุกเกม ลงเล่นและพักพร้อมกัน ปลดล็อคได้ทุกเมื่อ ล็อคระหว่างก๊วนได้
          โดยเกมที่ตีแล้วหรือกำลังตีจะไม่เปลี่ยน
        </p>
      </div>

      {pairs.length > 0 && (
        <ul className="space-y-1.5">
          {pairs.map(([a, b]) => (
            <li
              key={`${a}|${b}`}
              className="flex items-center justify-between gap-2 rounded-lg bg-gradient-to-r from-sky-50 to-pink-50 px-3 py-2 ring-1 ring-pink-200"
            >
              <span className="min-w-0 truncate font-medium">
                🔒 {name(a)} <span className="text-slate-400">+</span> {name(b)}
              </span>
              <Button variant="secondary" className="shrink-0" onClick={() => unlockPair(session.id, a, b)}>
                ปลดล็อค
              </Button>
            </li>
          ))}
        </ul>
      )}

      {candidates.length >= 2 ? (
        <>
          <p className="text-sm text-slate-600">เลือก 2 คนที่จะล็อคเป็นคู่กัน</p>
          <div className="flex flex-wrap gap-2">
            {candidates.map((p) => {
              const on = picked.includes(p.playerId);
              return (
                <button
                  key={p.playerId}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(p.playerId)}
                  className={`rounded-full px-3 py-1.5 text-sm transition ${
                    on ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-sky-100"
                  } ${p.active ? "" : "opacity-50"}`}
                >
                  {name(p.playerId)}
                </button>
              );
            })}
          </div>
          <Button className="w-full" onClick={lock} disabled={picked.length !== 2}>
            {picked.length === 2 ? `ล็อค ${name(picked[0])} + ${name(picked[1])}` : "เลือกให้ครบ 2 คน"}
          </Button>
        </>
      ) : (
        pairs.length === 0 && <p className="text-sm text-slate-500">เช็คอินอย่างน้อย 2 คนก่อน</p>
      )}
    </Card>
  );
}
