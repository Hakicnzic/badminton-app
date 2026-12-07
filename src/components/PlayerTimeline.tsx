"use client";

import { useState } from "react";
import { summarize } from "@/lib/history";
import type { PlayerId, Session } from "@/lib/types";
import { usePlayerNames } from "@/store/useAppStore";
import { Card } from "./ui";

/** One player's whole evening: who they partner and face, round by round. */
export function PlayerTimeline({ session }: { session: Session }) {
  const name = usePlayerNames();
  const [picked, setPicked] = useState<PlayerId | null>(session.participants[0]?.playerId ?? null);
  const { history, rests } = summarize(session.rounds);

  const others = session.participants.map((p) => p.playerId).filter((id) => id !== picked);
  const countList = (fn: (o: PlayerId) => number) =>
    others
      .map((o) => [o, fn(o)] as const)
      .sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0]), "th"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {session.participants.map((p) => (
          <button
            key={p.playerId}
            type="button"
            onClick={() => setPicked(p.playerId)}
            className={`rounded-full px-3 py-1.5 text-sm transition ${
              picked === p.playerId ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            } ${p.active ? "" : "opacity-50"}`}
          >
            {name(p.playerId)}
          </button>
        ))}
      </div>

      {picked && (
        <>
          <Card className="space-y-1">
            <h2 className="text-lg font-semibold">{name(picked)}</h2>
            <p className="text-sm text-slate-500">
              ลงเล่น {history.gamesOf(picked)} เกม · พัก {rests.get(picked) ?? 0} รอบ
            </p>
          </Card>

          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">รอบ</th>
                  <th className="px-2 py-2">คอร์ท</th>
                  <th className="px-3 py-2">คู่กับ</th>
                  <th className="px-3 py-2">เจอ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {session.rounds.map((r) => {
                  const m = r.matches.find((x) => [...x.teamA, ...x.teamB].includes(picked));
                  const resting = r.resting.includes(picked);
                  let partner = "";
                  let opponents = "";
                  if (m) {
                    const mine = m.teamA.includes(picked) ? m.teamA : m.teamB;
                    const theirs = m.teamA.includes(picked) ? m.teamB : m.teamA;
                    partner = name(mine[0] === picked ? mine[1] : mine[0]);
                    opponents = theirs.map(name).join(" + ");
                  }
                  return (
                    <tr key={r.index} className={m?.played ? "bg-slate-50/60 text-slate-400" : ""}>
                      <td className="px-3 py-2 font-semibold whitespace-nowrap tabular-nums">
                        {r.index + 1}
                        {m?.played && <span className="ml-1 text-xs font-normal">✓</span>}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {m ? (
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${
                              m.played ? "bg-slate-200 text-slate-500" : "bg-sky-600 text-white"
                            }`}
                          >
                            คอร์ท {m.court}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      {m ? (
                        <>
                          <td className="px-3 py-2 font-medium">{partner}</td>
                          <td className="px-3 py-2">{opponents}</td>
                        </>
                      ) : (
                        <td colSpan={2} className="px-3 py-2">
                          {resting ? (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                              พัก
                            </span>
                          ) : (
                            <span className="text-slate-400">ไม่ได้อยู่</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <CountCard title="คู่ด้วย" rows={countList((o) => history.partnerCount(picked, o))} name={name} />
            <CountCard title="เจอเป็นคู่แข่ง" rows={countList((o) => history.opponentCount(picked, o))} name={name} />
          </div>
        </>
      )}
    </div>
  );
}

function CountCard({
  title,
  rows,
  name,
}: {
  title: string;
  rows: (readonly [PlayerId, number])[];
  name: (id: PlayerId) => string;
}) {
  const never = rows.filter(([, c]) => c === 0);
  return (
    <Card className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <ul className="space-y-1 text-sm">
        {rows
          .filter(([, c]) => c > 0)
          .map(([id, c]) => (
            <li key={id} className="flex justify-between">
              <span>{name(id)}</span>
              <span className={`tabular-nums ${c > 1 ? "font-semibold text-amber-700" : "text-slate-500"}`}>
                {c} ครั้ง
              </span>
            </li>
          ))}
      </ul>
      {never.length > 0 && (
        <p className="text-xs text-slate-500">ยังไม่เคย: {never.map(([id]) => name(id)).join(", ")}</p>
      )}
    </Card>
  );
}
