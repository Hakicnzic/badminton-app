"use client";

import { useState } from "react";
import { History, summarize } from "@/lib/history";
import type { PlayerId, Session } from "@/lib/types";
import { usePlayerNames } from "@/store/useAppStore";
import { Card } from "./ui";

function cellColor(c: number): string {
  if (c === 0) return "text-slate-300";
  if (c === 1) return "bg-emerald-100 text-emerald-900";
  if (c === 2) return "bg-amber-200 text-amber-900";
  return "bg-rose-300 text-rose-950";
}

function Matrix({
  title,
  ids,
  count,
  name,
}: {
  title: string;
  ids: PlayerId[];
  count: (a: PlayerId, b: PlayerId) => number;
  name: (id: PlayerId) => string;
}) {
  return (
    <Card className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr>
              <th />
              {ids.map((id, i) => (
                <th key={id} className="w-6 font-normal text-slate-500" title={name(id)}>
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ids.map((a, i) => (
              <tr key={a}>
                <th className="max-w-28 truncate pr-2 text-left font-normal whitespace-nowrap text-slate-600">
                  <span className="text-slate-400">{i + 1}.</span> {name(a)}
                </th>
                {ids.map((b) => {
                  if (a === b) return <td key={b} className="h-6 w-6 rounded bg-slate-100" />;
                  const c = count(a, b);
                  return (
                    <td key={b} className={`h-6 w-6 rounded text-center tabular-nums ${cellColor(c)}`}>
                      {c || "·"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function StatsMatrix({ session }: { session: Session }) {
  const name = usePlayerNames();
  const [onlyPlayed, setOnlyPlayed] = useState(false);
  const { history, rests } = summarize(session.rounds, onlyPlayed);
  const ids = session.participants.map((p) => p.playerId);

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-full bg-white p-1 text-sm ring-1 ring-slate-200">
        {[
          [false, "ทั้งตาราง"],
          [true, "เฉพาะที่ตีแล้ว"],
        ].map(([v, label]) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => setOnlyPlayed(v as boolean)}
            className={`flex-1 rounded-full px-3 py-1.5 ${onlyPlayed === v ? "bg-slate-900 text-white" : "text-slate-600"}`}
          >
            {label as string}
          </button>
        ))}
      </div>

      <Summary ids={ids} history={history} rests={rests} name={name} />
      <Matrix title="จำนวนครั้งที่ได้คู่กัน" ids={ids} count={(a, b) => history.partnerCount(a, b)} name={name} />
      <Matrix title="จำนวนครั้งที่เจอกันเป็นคู่แข่ง" ids={ids} count={(a, b) => history.opponentCount(a, b)} name={name} />
      <p className="text-xs text-slate-500">
        <span className="rounded bg-emerald-100 px-1">1</span> ครั้งเดียว ·{" "}
        <span className="rounded bg-amber-200 px-1">2</span> ซ้ำ ·{" "}
        <span className="rounded bg-rose-300 px-1">3+</span> ซ้ำหลายครั้ง
      </p>
    </div>
  );
}

function Summary({
  ids,
  history,
  rests,
  name,
}: {
  ids: PlayerId[];
  history: History;
  rests: Map<PlayerId, number>;
  name: (id: PlayerId) => string;
}) {
  const newPartners = (p: PlayerId) => ids.filter((o) => o !== p && history.partnerCount(p, o) > 0).length;
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-3 py-2">ชื่อ</th>
            <th className="px-3 py-2 text-right">เกม</th>
            <th className="px-3 py-2 text-right">พัก</th>
            <th className="px-3 py-2 text-right">ได้คู่กับ (คน)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {ids.map((p) => (
            <tr key={p}>
              <td className="px-3 py-1.5">{name(p)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{history.gamesOf(p)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{rests.get(p) ?? 0}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {newPartners(p)}/{ids.length - 1}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
