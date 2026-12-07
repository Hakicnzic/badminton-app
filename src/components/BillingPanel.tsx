"use client";

import { useState } from "react";
import {
  SHUTTLES_PER_TUBE,
  computeBill,
  expenseAmount,
  formatTime,
  hourChoices,
  hourText,
  sessionTimes,
} from "@/lib/billing";
import { sessionBookings } from "@/lib/courts";
import { parseTime } from "@/lib/time";
import type { Expense, PlayerId, Session } from "@/lib/types";
import { useAppStore, usePlayerNames } from "@/store/useAppStore";
import { Button, Card } from "./ui";

const baht = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

const inputCls =
  "rounded-lg bg-white px-2 py-2 text-base ring-1 ring-slate-300 focus:ring-2 focus:ring-pink-500 focus:outline-none";

function shuttleText(count: number): string {
  const tubes = Math.floor(count / SHUTTLES_PER_TUBE);
  const rest = count % SHUTTLES_PER_TUBE;
  if (tubes === 0) return `${count} ลูก`;
  return rest === 0 ? `${tubes} หลอด (${count} ลูก)` : `${tubes} หลอด ${rest} ลูก (${count} ลูก)`;
}

/** Arrival times, who paid for courts and shuttles, and what each person owes. */
export function BillingPanel({ session }: { session: Session }) {
  const name = usePlayerNames();
  const setTimes = useAppStore((s) => s.setTimes);
  const addExpense = useAppStore((s) => s.addExpense);
  const updateExpense = useAppStore((s) => s.updateExpense);
  const removeExpense = useAppStore((s) => s.removeExpense);
  const [copied, setCopied] = useState("");

  const { start, end } = sessionTimes(session);
  const choices = hourChoices(session);
  const bill = computeBill(session);
  const byId = new Map(bill.people.map((p) => [p.playerId, p]));
  const expenses = session.expenses ?? [];
  const courts = expenses.filter((e) => e.kind === "court");
  const shuttles = expenses.filter((e) => e.kind === "shuttle");

  const payerSelect = (e: Expense) => (
    <select
      className={`${inputCls} min-w-0`}
      value={e.payerId ?? ""}
      onChange={(ev) => updateExpense(session.id, { ...e, payerId: ev.target.value || undefined })}
      aria-label="ใครจ่าย"
    >
      <option value="">ใครจ่าย?</option>
      {session.participants.map((p) => (
        <option key={p.playerId} value={p.playerId}>
          {name(p.playerId)}
        </option>
      ))}
    </select>
  );

  const num = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const summaryText = () => {
    const lines = [
      `${session.name} (${hourText(start)}–${hourText(end)} น.)`,
      `ค่าคอร์ท ${baht(bill.courtTotal)} บาท · ค่าลูก ${baht(bill.shuttleTotal)} บาท · ใช้ลูก ${shuttleText(bill.shuttles)}`,
      "",
      ...bill.people.map((p) => `${name(p.playerId)} ${p.hours} ชม. → ${p.due} บาท`),
    ];
    if (bill.transfers.length > 0) {
      lines.push("", "โอน:");
      for (const t of bill.transfers) lines.push(`${name(t.from)} → ${name(t.to)} ${baht(Math.round(t.amount))} บาท`);
    }
    return lines.join("\n");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText());
      setCopied("คัดลอกแล้ว วางในแชทได้เลย");
    } catch {
      setCopied("คัดลอกไม่ได้ — กดค้างที่ข้อความด้านล่างเพื่อคัดลอกเอง");
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">เวลามา–กลับ</h2>
          <span className="text-sm text-slate-600">
            {hourText(start)}–{hourText(end)} น. · คอร์ท{" "}
            {sessionBookings(session)
              .map((b) => `${b.court} (${hourText(parseTime(b.start))}–${hourText(parseTime(b.end))})`)
              .join(", ")}
          </span>
        </div>
        <p className="text-xs text-slate-500">
          เช็คอินแล้วระบบลงชั่วโมงให้เอง: มา 18.50 → 19, มา 19.10 หรือ 19.30 → 19 · กลับ 20.05 → 20, กลับ 20.30 → 21
          · แก้ได้ที่นี่
        </p>
        <ul className="divide-y divide-slate-100">
          {session.participants.map((p) => {
            const b = byId.get(p.playerId)!;
            return (
              <li key={p.playerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-2">
                <span className="truncate font-medium">{name(p.playerId)}</span>
                <span className="text-right text-sm whitespace-nowrap">
                  <span className="font-semibold text-pink-700">{b.hours} ชม.</span>{" "}
                  <span className="text-slate-500">
                    ({hourText(b.from)}–{hourText(b.to)} น.)
                  </span>
                </span>
                <div className="col-span-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <label className="flex items-center gap-1">
                    มา
                    <HourSelect
                      value={b.from}
                      options={choices.arrive}
                      onChange={(m) => setTimes(session.id, p.playerId, { arrivedAt: formatTime(m) })}
                      label={`ชั่วโมงที่มาของ ${name(p.playerId)}`}
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    กลับ
                    <HourSelect
                      value={p.leftAt && b.to < end ? b.to : end}
                      options={[...choices.leave.filter((m) => m > b.from), end]}
                      onChange={(m) =>
                        setTimes(session.id, p.playerId, { leftAt: m >= end ? "" : formatTime(m) })
                      }
                      label={`ชั่วโมงที่กลับของ ${name(p.playerId)}`}
                      lastLabel="อยู่ถึงเลิก"
                    />
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">ค่าคอร์ท</h2>
          <span className="text-sm text-slate-500">รวม {baht(bill.courtTotal)} บาท</span>
        </div>
        {courts.map((e) => (
          <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-center gap-2">
            {payerSelect(e)}
            <label className="flex items-center gap-1 text-sm text-slate-500">
              <input
                type="number"
                inputMode="decimal"
                min={0}
                className={`${inputCls} w-full`}
                value={e.kind === "court" ? e.amount || "" : ""}
                placeholder="บาท"
                onChange={(ev) => updateExpense(session.id, { ...e, amount: num(ev.target.value) } as Expense)}
                aria-label="จำนวนเงินค่าคอร์ท"
              />
            </label>
            <button
              type="button"
              className="h-10 w-10 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              onClick={() => removeExpense(session.id, e.id)}
              aria-label="ลบรายการ"
            >
              ×
            </button>
          </div>
        ))}
        <Button variant="secondary" onClick={() => addExpense(session.id, { kind: "court", amount: 0 })}>
          + เพิ่มค่าคอร์ท
        </Button>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">ค่าลูกแบด</h2>
          <span className="text-sm text-slate-500">
            {shuttleText(bill.shuttles)} · {baht(bill.shuttleTotal)} บาท
          </span>
        </div>
        {shuttles.map((e) =>
          e.kind !== "shuttle" ? null : (
            <div key={e.id} className="space-y-2 rounded-lg bg-slate-50 p-2">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                {payerSelect(e)}
                <button
                  type="button"
                  className="h-10 w-10 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  onClick={() => removeExpense(session.id, e.id)}
                  aria-label="ลบรายการ"
                >
                  ×
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  className={`${inputCls} w-20`}
                  value={e.quantity || ""}
                  placeholder="จำนวน"
                  onChange={(ev) => updateExpense(session.id, { ...e, quantity: num(ev.target.value) })}
                  aria-label="จำนวน"
                />
                <select
                  className={inputCls}
                  value={e.unit}
                  onChange={(ev) => updateExpense(session.id, { ...e, unit: ev.target.value as "shuttle" | "tube" })}
                  aria-label="หน่วย"
                >
                  <option value="shuttle">ลูก</option>
                  <option value="tube">หลอด</option>
                </select>
                <span>×</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  className={`${inputCls} w-24`}
                  value={e.unitPrice || ""}
                  placeholder="ราคา"
                  onChange={(ev) => updateExpense(session.id, { ...e, unitPrice: num(ev.target.value) })}
                  aria-label="ราคาต่อหน่วย"
                />
                <span>บาท/{e.unit === "tube" ? "หลอด" : "ลูก"}</span>
                <span className="ml-auto font-semibold text-slate-800">= {baht(expenseAmount(e))} บาท</span>
              </div>
            </div>
          ),
        )}
        <Button
          variant="secondary"
          onClick={() => addExpense(session.id, { kind: "shuttle", quantity: 1, unit: "tube", unitPrice: 0 })}
        >
          + เพิ่มค่าลูก
        </Button>
        <p className="text-xs text-slate-500">1 หลอด = {SHUTTLES_PER_TUBE} ลูก · ค่าลูกหารเท่ากันทุกคน</p>
      </Card>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">สรุปคนละเท่าไหร่</h2>
          <span className="text-sm text-slate-500">
            รวมทั้งหมด {baht(bill.courtTotal + bill.shuttleTotal)} บาท
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5 pr-2">ชื่อ</th>
                <th className="px-2 py-1.5 text-right">ชม.</th>
                <th className="px-2 py-1.5 text-right">คอร์ท</th>
                <th className="px-2 py-1.5 text-right">ลูก</th>
                <th className="py-1.5 pl-2 text-right">ต้องจ่าย</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bill.people.map((p) => (
                <tr key={p.playerId}>
                  <td className="max-w-28 truncate py-1.5 pr-2">{name(p.playerId)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{p.hours}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{baht(Math.round(p.court * 100) / 100)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{baht(Math.round(p.shuttle * 100) / 100)}</td>
                  <td className="py-1.5 pl-2 text-right font-semibold whitespace-nowrap tabular-nums text-pink-700">
                    {p.due} บาท
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          ค่าคอร์ทคิดราคาต่อคอร์ท-ชั่วโมงเท่ากัน แต่ละชั่วโมงคิดตามจำนวนคอร์ทที่จองในชั่วโมงนั้น หารคนที่อยู่ ·
          ยอดต้องจ่ายปัดเศษขึ้นเป็นบาท
        </p>

        {bill.transfers.length > 0 && (
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-700">ใครโอนให้ใคร</h3>
            <ul className="space-y-1">
              {bill.transfers.map((t) => (
                <TransferRow key={`${t.from}>${t.to}`} from={t.from} to={t.to} amount={t.amount} name={name} />
              ))}
            </ul>
            <p className="text-xs text-slate-500">เศษจากการปัดขึ้นจะเข้าคนที่จ่ายไปมากที่สุด</p>
          </div>
        )}
        {expenses.some((e) => !e.payerId) && (
          <p className="text-xs text-amber-700">มีรายการที่ยังไม่ได้เลือกว่าใครจ่าย — ยอดนั้นยังไม่มีใครได้คืน</p>
        )}

        <Button className="w-full" onClick={copy}>
          คัดลอกสรุปไปวางในแชท
        </Button>
        {copied && <p className="text-sm text-slate-600">{copied}</p>}
        {copied.startsWith("คัดลอกไม่ได้") && (
          <pre className="rounded-lg bg-slate-50 p-2 text-xs whitespace-pre-wrap select-all">{summaryText()}</pre>
        )}
      </Card>
    </div>
  );
}

function TransferRow({
  from,
  to,
  amount,
  name,
}: {
  from: PlayerId;
  to: PlayerId;
  amount: number;
  name: (id: PlayerId) => string;
}) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg bg-gradient-to-r from-sky-50 to-pink-50 px-3 py-2">
      <span className="min-w-0 truncate">
        <span className="font-medium">{name(from)}</span> <span className="text-slate-400">→</span>{" "}
        <span className="font-medium">{name(to)}</span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{baht(Math.round(amount))} บาท</span>
    </li>
  );
}

/** Pick a clock hour (24-hour, whole hours only). */
function HourSelect({
  value,
  options,
  onChange,
  label,
  lastLabel,
}: {
  value: number;
  options: number[];
  onChange: (minutes: number) => void;
  label: string;
  /** Text for the last option instead of its hour, e.g. "stayed to the end". */
  lastLabel?: string;
}) {
  const list = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <select
      className={`${inputCls} tabular-nums`}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
    >
      {list.map((m, i) => (
        <option key={m} value={m}>
          {lastLabel && i === list.length - 1 ? `${lastLabel} (${hourText(m)})` : `${hourText(m)} น.`}
        </option>
      ))}
    </select>
  );
}
