"use client";

import Link from "next/link";
import { RosterManager } from "@/components/RosterManager";
import { DataBackup } from "@/components/DataBackup";
import { Card, LinkButton } from "@/components/ui";
import { firstOpenRound } from "@/lib/scheduler";
import { useAppStore } from "@/store/useAppStore";

export default function HomePage() {
  const sessions = useAppStore((s) => s.sessions);

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 pb-16">
      <header className="flex items-center justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-bold">🏸 จับคู่แบด</h1>
          <p className="text-sm text-slate-500">จัดคู่ให้ได้เล่นกับทุกคน ไม่ซ้ำหน้า</p>
        </div>
        <LinkButton href="/session/new">+ สร้างก๊วนใหม่</LinkButton>
      </header>

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-700">ก๊วนของฉัน</h2>
        {sessions.length === 0 ? (
          <Card className="text-center text-slate-500">
            ยังไม่มีก๊วน — กด <Link className="font-medium text-emerald-700 underline" href="/session/new">สร้างก๊วนใหม่</Link>{" "}
            ใส่ชื่อเพื่อน จำนวนคอร์ท และเวลาที่ตี แล้วระบบจะจัดคู่ให้ทั้งหมด
          </Card>
        ) : (
          <ul className="space-y-2">
            {sessions.map((s) => {
              const done = Math.min(firstOpenRound(s.rounds), s.rounds.length);
              const active = s.participants.filter((p) => p.active).length;
              return (
                <li key={s.id}>
                  <Link href={`/session/${s.id}`} className="block">
                    <Card className="flex items-center justify-between gap-3 transition hover:ring-emerald-400">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{s.name}</div>
                        <div className="text-sm text-slate-500">
                          {new Date(s.createdAt).toLocaleDateString("th-TH", { dateStyle: "medium" })} · {active} คน ·{" "}
                          {s.courts} คอร์ท
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-sm">
                        <div className="font-semibold tabular-nums">
                          {done}/{s.rounds.length}
                        </div>
                        <div className="text-slate-500">รอบที่ตีแล้ว</div>
                      </div>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <RosterManager />
      <DataBackup />
    </main>
  );
}
