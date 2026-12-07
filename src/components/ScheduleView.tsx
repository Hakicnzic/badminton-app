"use client";

import { History, pairKey } from "@/lib/history";
import { firstOpenRound, isLocked } from "@/lib/scheduler";
import type { Match, PlayerId, Round, Session } from "@/lib/types";
import { useAppStore, usePlayerNames } from "@/store/useAppStore";
import { Fragment } from "react";
import { Button, Card } from "./ui";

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

export function ScheduleView({ session, onCheckIn }: { session: Session; onCheckIn: () => void }) {
  const name = usePlayerNames();
  const setMatchPlayed = useAppStore((s) => s.setMatchPlayed);
  const setPlayedThrough = useAppStore((s) => s.setPlayedThrough);
  const setMatchPlaying = useAppStore((s) => s.setMatchPlaying);
  const cancelMatch = useAppStore((s) => s.cancelMatch);
  const notes = annotate(session);
  const current = firstOpenRound(session.rounds);
  const lockedKeys = new Set((session.lockedPairs ?? []).map(([a, b]) => pairKey(a, b)));

  if (session.rounds.length === 0) {
    return (
      <Card className="space-y-3 text-center text-slate-500">
        <p>ยังไม่ได้จัดคู่ — เช็คอินก่อนว่าใครมาบ้าง</p>
        <Button onClick={onCheckIn}>ไปเช็คอิน</Button>
      </Card>
    );
  }

  // Finished rounds drop to the bottom so what's next is always on top.
  const isDone = (r: Round) => r.matches.length > 0 && r.matches.every((m) => m.played);
  const ordered = [...session.rounds.filter((r) => !isDone(r)), ...session.rounds.filter(isDone)];
  const doneCount = session.rounds.filter(isDone).length;

  const jump = (i: number) =>
    document.getElementById(`round-${i + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="ไปที่รอบ">
        {session.rounds.map((r) => {
          const played = r.matches.length > 0 && r.matches.every((m) => m.played);
          return (
            <button
              key={r.index}
              type="button"
              onClick={() => jump(r.index)}
              className={`h-9 min-w-9 shrink-0 rounded-full px-2 text-sm font-medium tabular-nums ${
                r.index === current
                  ? "bg-pink-600 text-white"
                  : played
                    ? "bg-slate-200 text-slate-500"
                    : "bg-white text-slate-700 ring-1 ring-slate-200"
              }`}
            >
              {r.index + 1}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        แตะ “เริ่มตี” ตอนลงคอร์ท และ “ตีแล้ว” เมื่อจบเกม คอร์ทไหนว่างก่อนเริ่มเกมถัดไปได้เลยไม่ต้องรอคอร์ทอื่น
        เกมที่เริ่มหรือจบแล้วจะไม่ถูกเปลี่ยน และนับเป็นประวัติตอนจัดคู่ใหม่
      </p>

      {ordered.map((r, i) => {
        const allPlayed = isDone(r);
        const isCurrent = r.index === current;
        const firstDone = allPlayed && (i === 0 || !isDone(ordered[i - 1]));
        return (
          <Fragment key={r.index}>
            {firstDone && <h3 className="pt-2 text-sm font-semibold text-slate-500">ตีจบแล้ว ({doneCount} รอบ)</h3>}
            <section
                id={`round-${r.index + 1}`}
              className={`scroll-mt-16 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ${
                isCurrent ? "ring-2 ring-pink-500" : "ring-slate-200"
              }`}
            >
              <header
                className={`flex items-center justify-between gap-2 px-4 py-2.5 ${
                  isCurrent
                    ? "bg-gradient-to-r from-pink-500 to-sky-500 text-white"
                    : allPlayed
                      ? "bg-slate-100 text-slate-500"
                      : "bg-sky-700 text-white"
                }`}
              >
                <div className="flex items-baseline gap-2">
                  <h3 className="text-lg font-bold">รอบ {r.index + 1}</h3>
                  {isCurrent && <span className="text-xs font-medium">● กำลังจะตี</span>}
                  {allPlayed && <span className="text-xs">✓ ตีแล้ว</span>}
                </div>
                <button
                  type="button"
                  className={`shrink-0 rounded-lg px-2 py-1 text-xs ring-1 ${
                    allPlayed ? "ring-slate-300 hover:bg-white" : "ring-white/40 hover:bg-white/10"
                  }`}
                  onClick={() => setPlayedThrough(session.id, allPlayed ? r.index - 1 : r.index)}
                >
                  {allPlayed ? "ยกเลิก" : "ตีถึงรอบนี้แล้ว"}
                </button>
              </header>

              {r.matches.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">ไม่มีเกม (คนไม่พอ)</p>
              ) : (
                <div className="overflow-x-auto">
                  <div
                    className="grid gap-1.5 p-2 sm:gap-2 sm:p-3"
                    style={{ gridTemplateColumns: `repeat(${r.matches.length}, minmax(6.75rem, 1fr))` }}
                  >
                    {r.matches.map((m) => {
                      const prev = session.rounds[r.index - 1];
                      const waiting = !!prev?.matches.some((x) => x.court === m.court && x.playing && !x.played);
                      const othersDone = r.matches.some((x) => x.id !== m.id && x.played);
                      return (
                        <CourtColumn
                          key={m.id}
                          match={m}
                          note={notes.get(m.id)}
                          name={name}
                          lockedKeys={lockedKeys}
                          waitingForRound={waiting ? r.index : null}
                          ask={othersDone && !isLocked(m) && !waiting}
                          onPlayed={(played) => setMatchPlayed(session.id, m.id, played)}
                          onStart={() => setMatchPlaying(session.id, m.id)}
                          onCancel={() => cancelMatch(session.id, m.id)}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {r.resting.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-500">พัก</span>
                  {r.resting.map((id) => (
                    <span key={id} className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                      {name(id)}
                    </span>
                  ))}
                </div>
              )}
            </section>
          </Fragment>
        );
      })}
    </div>
  );
}

function Team({
  ids,
  name,
  repeat,
  side,
  locked,
}: {
  ids: PlayerId[];
  name: (id: PlayerId) => string;
  repeat: number;
  side: "a" | "b";
  locked: boolean;
}) {
  const box = side === "a" ? "bg-sky-100 ring-sky-200" : "bg-pink-100 ring-pink-200";
  const chip = side === "a" ? "text-sky-900 ring-sky-200" : "text-pink-900 ring-pink-200";
  return (
    <div className={`space-y-1 rounded-lg p-1 ring-1 ${box}`}>
      {ids.map((id) => (
        <div
          key={id}
          className={`truncate rounded-md bg-white px-2 py-1.5 text-center text-base leading-tight font-semibold ring-1 ${chip}`}
        >
          {name(id)}
        </div>
      ))}
      {locked ? (
        <div className="text-center text-xs text-slate-500">🔒 ล็อคคู่</div>
      ) : (
        repeat > 0 && <div className="text-center text-xs text-amber-700">คู่กันครั้งที่ {repeat + 1}</div>
      )}
    </div>
  );
}

/**
 * One court in a round: team A on top, team B below, and its state:
 * not started → on court (เริ่มตี) → played (ตีแล้ว).
 */
function CourtColumn({
  match,
  note,
  name,
  lockedKeys,
  waitingForRound,
  ask,
  onPlayed,
  onStart,
  onCancel,
}: {
  match: Match;
  note?: MatchNote;
  name: (id: PlayerId) => string;
  lockedKeys: Set<string>;
  /** Previous game on this court (shown as round number) is still being played. */
  waitingForRound: number | null;
  /** Other courts in this round are done but this game is not started: ask what happened. */
  ask: boolean;
  onPlayed: (played: boolean) => void;
  onStart: () => void;
  onCancel: () => void;
}) {
  const playing = !!match.playing && !match.played;
  return (
    <div
      className={`flex flex-col gap-1.5 rounded-lg p-1.5 text-sm ring-1 sm:p-2 ${
        match.played ? "bg-slate-50 opacity-70 ring-slate-200" : playing ? "ring-2 ring-pink-400" : "ring-slate-200"
      }`}
    >
      <div
        className={`rounded-md py-1 text-center text-sm font-semibold text-white ${playing ? "bg-pink-500" : "bg-sky-600"}`}
      >
        คอร์ท {match.court}
        {playing && <span className="ml-1 text-xs font-medium">● กำลังตี</span>}
      </div>
      <Team
        ids={match.teamA}
        name={name}
        repeat={note?.partnerBefore[0] ?? 0}
        side="a"
        locked={lockedKeys.has(pairKey(...match.teamA))}
      />
      <div className="-my-1 flex justify-center">
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">VS</span>
      </div>
      <Team
        ids={match.teamB}
        name={name}
        repeat={note?.partnerBefore[1] ?? 0}
        side="b"
        locked={lockedKeys.has(pairKey(...match.teamB))}
      />
      {note && note.rematches.length > 0 && (
        <div className="text-xs text-slate-400">
          เคยเจอกัน: {note.rematches.map(([a, b]) => `${name(a)}–${name(b)}`).join(", ")}
        </div>
      )}

      <div className="mt-auto space-y-1.5">
        {waitingForRound !== null && !match.played && !playing && (
          <div className="rounded-md bg-sky-50 px-2 py-1 text-center text-xs text-sky-800">
            รอคอร์ท {match.court} ว่าง (ยังตีรอบ {waitingForRound} อยู่)
          </div>
        )}

        {ask && (
          <div className="space-y-1.5 rounded-md bg-amber-50 p-1.5 ring-1 ring-amber-200">
            <div className="text-center text-xs text-amber-900">คอร์ทอื่นตีเสร็จแล้ว เกมนี้…</div>
            <button
              type="button"
              onClick={onStart}
              className="w-full rounded-md bg-pink-500 py-1.5 text-sm font-medium text-white hover:bg-pink-600"
            >
              กำลังตีอยู่
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="w-full rounded-md bg-white py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
            >
              ยกเลิก จัดคู่ใหม่
            </button>
          </div>
        )}

        {match.played ? (
          <button
            type="button"
            aria-pressed
            onClick={() => onPlayed(false)}
            className="w-full rounded-md bg-slate-200 py-1.5 text-sm font-medium text-slate-600"
          >
            ✓ ตีแล้ว
          </button>
        ) : playing ? (
          <>
            <button
              type="button"
              onClick={() => onPlayed(true)}
              className="w-full rounded-md bg-pink-500 py-1.5 text-sm font-medium text-white hover:bg-pink-600"
            >
              ตีแล้ว
            </button>
            <button type="button" onClick={onCancel} className="w-full text-xs text-slate-400 underline">
              ยกเลิกเกมนี้
            </button>
          </>
        ) : ask ? (
          <button
            type="button"
            onClick={() => onPlayed(true)}
            className="w-full rounded-md py-1.5 text-sm font-medium text-pink-700 ring-1 ring-pink-300 hover:bg-pink-50"
          >
            ตีเสร็จแล้ว
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={onStart}
                className="rounded-md py-1.5 text-sm font-medium text-sky-700 ring-1 ring-sky-300 hover:bg-sky-50"
              >
                เริ่มตี
              </button>
              <button
                type="button"
                onClick={() => onPlayed(true)}
                className="rounded-md py-1.5 text-sm font-medium text-pink-700 ring-1 ring-pink-300 hover:bg-pink-50"
              >
                ตีแล้ว
              </button>
          </div>
        )}
      </div>
    </div>
  );
}
