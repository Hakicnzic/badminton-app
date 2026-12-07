"use client";

import Link from "next/link";
import { useState } from "react";
import { RosterManager } from "@/components/RosterManager";
import { SchoolLogo } from "@/components/SchoolLogo";
import { DataBackup } from "@/components/DataBackup";
import { Card, LinkButton } from "@/components/ui";
import { firstOpenRound } from "@/lib/scheduler";
import { useAppStore } from "@/store/useAppStore";

export default function HomePage() {
  const sessions = useAppStore((s) => s.sessions);
  const deleteSession = useAppStore((s) => s.deleteSession);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 pb-16">
      <header className="flex items-center justify-between gap-3 pt-2">
        <div className="flex min-w-0 items-center gap-3">
          <SchoolLogo size={52} />
          <div className="min-w-0">
            <h1 className="bg-gradient-to-r from-pink-600 to-sky-600 bg-clip-text text-2xl font-bold text-transparent">
              จับคู่แบด
            </h1>
            <p className="text-sm text-slate-500">จัดคู่ให้ได้เล่นกับทุกคน ไม่ซ้ำหน้า</p>
          </div>
        </div>
        <LinkButton href="/session/new" className="shrink-0 whitespace-nowrap">
          + สร้างก๊วนใหม่
        </LinkButton>
      </header>

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-700">ก๊วนของฉัน</h2>
        {sessions.length === 0 ? (
          <Card className="text-center text-slate-500">
            ยังไม่มีก๊วน — กด <Link className="font-medium text-pink-700 underline" href="/session/new">สร้างก๊วนใหม่</Link>{" "}
            ใส่ชื่อเพื่อน จำนวนคอร์ท และเวลาที่ตี แล้วระบบจะจัดคู่ให้ทั้งหมด
          </Card>
        ) : (
          <ul className="space-y-2">
            {sessions.map((s) => {
              const done = Math.min(firstOpenRound(s.rounds), s.rounds.length);
              const active = s.participants.filter((p) => p.active).length;
              return (
                <li key={s.id}>
                  <Card className="flex items-center gap-3 transition hover:ring-pink-400">
                    <Link href={`/session/${s.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{s.name}</div>
                        <div className="text-sm text-slate-500">
                          {new Date(s.createdAt).toLocaleDateString("th-TH", { dateStyle: "medium" })} · {active} คน ·{" "}
                          {s.courts} คอร์ท
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-sm">
                        {s.rounds.length === 0 ? (
                          <div className="font-medium text-pink-700">รอเช็คอิน</div>
                        ) : (
                          <>
                            <div className="font-semibold tabular-nums">
                              {done}/{s.rounds.length}
                            </div>
                            <div className="text-slate-500">รอบที่ตีแล้ว</div>
                          </>
                        )}
                      </div>
                    </Link>
                    <div className="-mr-2 flex shrink-0 items-center gap-1">
                      {confirmId === s.id ? (
                        <>
                          <button
                            type="button"
                            className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700"
                            onClick={() => {
                              deleteSession(s.id);
                              setConfirmId(null);
                            }}
                          >
                            ลบเลย
                          </button>
                          <button
                            type="button"
                            className="rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-100"
                            onClick={() => setConfirmId(null)}
                          >
                            ยกเลิก
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`ลบ ${s.name}`}
                          title="ลบก๊วน"
                          onClick={() => setConfirmId(s.id)}
                        >
                          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </Card>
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
