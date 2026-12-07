"use client";

import { History } from "@/lib/history";
import { firstOpenRound } from "@/lib/scheduler";
import type { Match, PlayerId, Session } from "@/lib/types";
import { useAppStore, usePlayerNames } from "@/store/useAppStore";
import { Card, formatMinutes } from "./ui";

interface MatchNote {
  /** Times each team has partnered before this game (0 = new pair). */
  partnerBefore: [number, number];
  /** Opponent pairs in this game who have faced each other before. */
  rematches: [PlayerId, PlayerId][];
}

/** For every game, how often the same pairings happened earlier in the schedule. */
function annotate(session: Session): Map<string, MatchNote> {
  const h = new History();
  const notes = new Map<string, MatchNote>();
  for (const r of session.rounds) {
    for (const m of r.matches) {
      const rematches: [PlayerId, PlayerId][] = [];
      for (const a of m.teamA) for (const b of m.teamB) if (h.opponentCount(a, b) > 0) rematches.push([a, b]);
      notes.set(m.id, {
        partnerBefore: [h.partnerCount(...m.teamA), h.partnerCount(...m.teamB)],
        rematches,
      });
    }
    for (const m of r.matches) h.addMatch(m);
  }
  return notes;
}

export function ScheduleView({ session }: { session: Session }) {
  const name = usePlayerNames();
  const setMatchPlayed = useAppStore((s) => s.setMatchPlayed);
  const setPlayedThrough = useAppStore((s) => s.setPlayedThrough);
  const notes = annotate(session);
  const current = firstOpenRound(session.rounds);

  if (session.rounds.length === 0) {
    return <Card className="text-center text-slate-500">ยังไม่มีตาราง ต้องมีผู้เล่นอย่างน้อย 4 คน</Card>;
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        ติ๊ก “ตีแล้ว” เมื่อจบเกม — เกมที่ติ๊กแล้วจะถูกล็อกและนับเป็นประวัติเวลาจัดคู่ใหม่
      </p>
      {session.rounds.map((r) => {
        const allPlayed = r.matches.length > 0 && r.matches.every((m) => m.played);
        const start = r.index * session.minutesPerGame;
        return (
          <Card
            key={r.index}
            id={`round-${r.index + 1}`}
            className={`space-y-3 ${r.index === current ? "ring-2 ring-emerald-500" : ""} ${allPlayed ? "opacity-60" : ""}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-semibold">รอบ {r.index + 1}</span>
                <span className="ml-2 text-sm text-slate-500">
                  {formatMinutes(start)}–{formatMinutes(start + session.minutesPerGame)}
                </span>
                {r.index === current && (
                  <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                    ถัดไป
                  </span>
                )}
              </div>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-xs text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                onClick={() => setPlayedThrough(session.id, allPlayed ? r.index - 1 : r.index)}
              >
                {allPlayed ? "ยกเลิกตีแล้ว" : "ตีถึงรอบนี้แล้ว"}
              </button>
            </div>

            {r.matches.length === 0 && <p className="text-sm text-slate-500">ไม่มีเกม (คนไม่พอ)</p>}

            <div className="grid gap-2 sm:grid-cols-2">
              {r.matches.map((m) => (
                <MatchCard
                  key={m.id}
                  match={m}
                  note={notes.get(m.id)}
                  name={name}
                  onToggle={(played) => setMatchPlayed(session.id, m.id, played)}
                />
              ))}
            </div>

            {r.resting.length > 0 && (
              <p className="text-sm text-slate-500">
                <span className="font-medium text-slate-600">พัก:</span> {r.resting.map(name).join(", ")}
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function Team({ ids, name, repeat, color }: { ids: PlayerId[]; name: (id: PlayerId) => string; repeat: number; color: string }) {
  return (
    <div className={`rounded-lg px-2 py-1.5 ${color}`}>
      <div className="font-medium leading-snug">
        {name(ids[0])} <span className="text-slate-400">+</span> {name(ids[1])}
      </div>
      {repeat > 0 && <div className="text-xs text-amber-700">คู่กันครั้งที่ {repeat + 1}</div>}
    </div>
  );
}

function MatchCard({
  match,
  note,
  name,
  onToggle,
}: {
  match: Match;
  note?: MatchNote;
  name: (id: PlayerId) => string;
  onToggle: (played: boolean) => void;
}) {
  return (
    <div className={`rounded-lg p-2 ring-1 ${match.played ? "bg-slate-50 ring-slate-200" : "ring-slate-200"}`}>
      <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
        <span className="font-semibold text-slate-700">คอร์ท {match.court}</span>
        <label className="flex cursor-pointer items-center gap-1">
          <input type="checkbox" checked={match.played} onChange={(e) => onToggle(e.target.checked)} />
          ตีแล้ว
        </label>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
        <Team ids={match.teamA} name={name} repeat={note?.partnerBefore[0] ?? 0} color="bg-sky-50" />
        <span className="text-xs font-semibold text-slate-400">VS</span>
        <Team ids={match.teamB} name={name} repeat={note?.partnerBefore[1] ?? 0} color="bg-rose-50" />
      </div>
      {note && note.rematches.length > 0 && (
        <div className="mt-1 text-xs text-slate-400">
          เคยเจอกันแล้ว: {note.rematches.map(([a, b]) => `${name(a)}–${name(b)}`).join(", ")}
        </div>
      )}
    </div>
  );
}
