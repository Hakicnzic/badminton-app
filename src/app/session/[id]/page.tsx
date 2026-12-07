"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BillingPanel } from "@/components/BillingPanel";
import { PlayerPanel } from "@/components/PlayerPanel";
import { PlayerTimeline } from "@/components/PlayerTimeline";
import { ScheduleView } from "@/components/ScheduleView";
import { StatsMatrix } from "@/components/StatsMatrix";
import { Button, Card } from "@/components/ui";
import { firstOpenRound } from "@/lib/scheduler";
import { useAppStore, useSession } from "@/store/useAppStore";

const tabs = [
  { key: "schedule", label: "ตารางคู่" },
  { key: "players", label: "เช็คอิน" },
  { key: "person", label: "รายคน" },
  { key: "stats", label: "สถิติ" },
  { key: "bill", label: "คิดเงิน" },
] as const;
type Tab = (typeof tabs)[number]["key"];

export default function SessionPage() {
  const { id } = useParams<{ id: string }>();
  const session = useSession(id);
  const replan = useAppStore((s) => s.replan);
  // A new session has no pairs yet: start on check-in.
  const [tab, setTab] = useState<Tab>(() => (session && session.rounds.length > 0 ? "schedule" : "players"));
  const generate = () => {
    replan(id);
    setTab("schedule");
    window.scrollTo(0, 0);
  };

  if (!session) {
    return (
      <main className="mx-auto max-w-3xl p-4">
        <Card className="text-center">
          ไม่พบก๊วนนี้ในเครื่องนี้{" "}
          <Link href="/" className="text-pink-700 underline">
            กลับหน้าแรก
          </Link>
        </Card>
      </main>
    );
  }

  const active = session.participants.filter((p) => p.active).length;
  const done = Math.min(firstOpenRound(session.rounds), session.rounds.length);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
      <header className="flex items-start gap-3 pt-2">
        <Link href="/" className="pt-1 text-slate-500 hover:text-slate-800" aria-label="กลับ">
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{session.name}</h1>
          <p className="text-sm text-slate-500">
            {active} คน · {session.courts} คอร์ท · {session.minutesPerGame} นาที/เกม · ตีแล้ว {done}/
            {session.rounds.length} รอบ
          </p>
        </div>
      </header>

      {session.rounds.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-pink-50 p-3 text-sm text-pink-900 ring-1 ring-pink-200">
          <span>
            {active < 4
              ? `เช็คอินว่าใครมาบ้าง (ตอนนี้ ${active} คน ต้องมีอย่างน้อย 4 คน)`
              : `เช็คอินแล้ว ${active} คน — พร้อมจัดคู่ ${session.totalRounds} รอบ`}
          </span>
          {active >= 4 && <Button onClick={generate}>จัดคู่เลย</Button>}
        </div>
      ) : (
        session.needsReplan && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <span>ผู้เล่น คอร์ท หรือคู่ที่ล็อคเปลี่ยน — จัดคู่ใหม่เฉพาะเกมที่ยังไม่ได้เริ่มตี</span>
            <Button onClick={generate}>จัดคู่ใหม่</Button>
          </div>
        )
      )}

      <nav className="sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto bg-white/80 px-4 py-2 backdrop-blur">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition ${
              tab === t.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "schedule" && <ScheduleView session={session} onCheckIn={() => setTab("players")} />}
      {tab === "players" && <PlayerPanel session={session} onPlanned={generate} />}
      {tab === "person" && <PlayerTimeline session={session} />}
      {tab === "stats" && <StatsMatrix session={session} />}
      {tab === "bill" && <BillingPanel session={session} />}
    </main>
  );
}
