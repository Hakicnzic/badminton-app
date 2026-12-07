import type { Expense, PlayerId, Session } from "./types";

/** Shuttles in one tube. */
export const SHUTTLES_PER_TUBE = 12;
/** Minutes either side of the hour that still count as that hour. */
const GRACE = 10;

export function parseTime(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatTime(minutes: number): string {
  const day = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(day / 60)).padStart(2, "0")}:${String(day % 60).padStart(2, "0")}`;
}

/** Clock time as people say it: 18 for 18:00, 22.30 for 22:30 (24-hour). */
export function hourText(minutes: number): string {
  const day = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(day / 60);
  const m = day % 60;
  return m === 0 ? String(h) : `${h}.${String(m).padStart(2, "0")}`;
}

/** Current local time as HH:mm. */
export function nowTime(d = new Date()): string {
  return formatTime(d.getHours() * 60 + d.getMinutes());
}

/** Times a little before the start belong to the same day; much earlier ones are after midnight. */
function onTimeline(t: number, start: number): number {
  return t < start - 6 * 60 ? t + 1440 : t;
}

/**
 * Hour the player starts paying from: within 10 minutes before the hour counts as
 * that hour (18:50 → 19:00); anything up to :49 counts as the hour it is in (19:30 → 19:00).
 */
export function billedStart(arrival: number, start: number, end: number): number {
  const a = onTimeline(arrival, start);
  const slot = Math.floor((a + GRACE - start) / 60);
  return Math.min(end, Math.max(start, start + slot * 60));
}

/** Hour the player pays until: up to 10 minutes past the hour rounds down (20:05 → 20:00), more rounds up. */
export function billedEnd(leave: number, start: number, end: number): number {
  const l = onTimeline(leave, start);
  const slot = Math.ceil((l - GRACE - start) / 60);
  return Math.max(start, Math.min(end, start + slot * 60));
}

/** A recorded time far outside the session (e.g. a check-in done the day before) is not a real arrival. */
function arrivalInWindow(t: number, start: number, end: number): number {
  const x = onTimeline(t, start);
  return x < start - 60 || x >= end ? start : x;
}

function leaveInWindow(t: number, start: number, end: number): number {
  const x = onTimeline(t, start);
  return x <= start || x > end + 60 ? end : x;
}

/**
 * The billed hour to store when someone checks in now, as HH:00.
 * Outside the session window it falls back to the start.
 */
export function arrivalHourNow(session: Session, d = new Date()): string {
  const { start, end } = sessionTimes(session);
  return formatTime(billedStart(arrivalInWindow(parseTime(nowTime(d)), start, end), start, end));
}

/** The billed hour to store when someone leaves now, or undefined if it is outside the session. */
export function leaveHourNow(session: Session, d = new Date()): string | undefined {
  const { start, end } = sessionTimes(session);
  const t = leaveInWindow(parseTime(nowTime(d)), start, end);
  return t >= end ? undefined : formatTime(billedEnd(t, start, end));
}

/** Hours someone can arrive at (start .. last full hour) and leave at (after start .. end). */
export function hourChoices(session: Session): { arrive: number[]; leave: number[] } {
  const { start, end } = sessionTimes(session);
  const arrive: number[] = [];
  for (let t = start; t < end; t += 60) arrive.push(t);
  const leave: number[] = [];
  for (let t = start + 60; t < end; t += 60) leave.push(t);
  return { arrive, leave };
}

export function expenseAmount(e: Expense): number {
  if (e.kind === "court") return e.amount;
  return e.quantity * e.unitPrice;
}

export function shuttleCount(e: Expense): number {
  if (e.kind !== "shuttle") return 0;
  return e.unit === "tube" ? e.quantity * SHUTTLES_PER_TUBE : e.quantity;
}

export interface PersonBill {
  playerId: PlayerId;
  /** Billed window, minutes since midnight (may pass 24:00). */
  from: number;
  to: number;
  hours: number;
  court: number;
  shuttle: number;
  /** court + shuttle, exact. */
  total: number;
  /** What to ask for: total rounded up to whole baht. */
  due: number;
  paid: number;
  /** paid - due. Positive: gets money back. */
  net: number;
}

export interface Transfer {
  from: PlayerId;
  to: PlayerId;
  amount: number;
}

export interface Bill {
  start: number;
  end: number;
  courtTotal: number;
  shuttleTotal: number;
  shuttles: number;
  people: PersonBill[];
  transfers: Transfer[];
}

export function sessionTimes(session: Session): { start: number; end: number } {
  const start = parseTime(session.startTime ?? "18:00");
  return { start, end: start + session.durationMinutes };
}

/**
 * Who pays what. Court cost is split hour by hour among the people there in that hour;
 * shuttles are split equally among everyone who came.
 */
export function computeBill(session: Session): Bill {
  const { start, end } = sessionTimes(session);
  const expenses = session.expenses ?? [];
  const courtTotal = expenses.filter((e) => e.kind === "court").reduce((s, e) => s + expenseAmount(e), 0);
  const shuttleTotal = expenses.filter((e) => e.kind === "shuttle").reduce((s, e) => s + expenseAmount(e), 0);
  const shuttles = expenses.reduce((s, e) => s + shuttleCount(e), 0);

  const people = session.participants.map((p) => {
    const arrived = p.arrivedAt ? parseTime(p.arrivedAt) : start;
    const left = p.leftAt ? parseTime(p.leftAt) : end;
    const from = billedStart(Number.isNaN(arrived) ? start : arrivalInWindow(arrived, start, end), start, end);
    const to = Math.max(from, billedEnd(Number.isNaN(left) ? end : leaveInWindow(left, start, end), start, end));
    return { playerId: p.playerId, from, to };
  });

  // Court: cost per minute of the booking, each hour shared by whoever is there.
  const court = new Map<PlayerId, number>(people.map((p) => [p.playerId, 0]));
  const perMinute = end > start ? courtTotal / (end - start) : 0;
  for (let s = start; s < end; s += 60) {
    const e = Math.min(end, s + 60);
    const there = people.filter((p) => p.from <= s && p.to >= e);
    // Nobody billed for this hour: share it among everyone rather than lose it.
    const payers = there.length > 0 ? there : people;
    for (const p of payers) court.set(p.playerId, court.get(p.playerId)! + (perMinute * (e - s)) / payers.length);
  }

  const shuttleEach = people.length > 0 ? shuttleTotal / people.length : 0;
  const paid = new Map<PlayerId, number>();
  for (const e of expenses) {
    if (e.payerId) paid.set(e.payerId, (paid.get(e.payerId) ?? 0) + expenseAmount(e));
  }

  const bills: PersonBill[] = people.map((p) => {
    const c = court.get(p.playerId)!;
    const total = c + shuttleEach;
    const due = Math.ceil(total - 1e-9);
    const got = paid.get(p.playerId) ?? 0;
    return {
      playerId: p.playerId,
      from: p.from,
      to: p.to,
      hours: (p.to - p.from) / 60,
      court: c,
      shuttle: shuttleEach,
      total,
      due,
      paid: got,
      net: got - due,
    };
  });

  return { start, end, courtTotal, shuttleTotal, shuttles, people: bills, transfers: settle(bills) };
}

/**
 * Fewest simple transfers: biggest debts go to biggest creditors. Rounding each share
 * up leaves a few baht over; that goes to whoever paid the most.
 */
export function settle(bills: Pick<PersonBill, "playerId" | "net" | "paid">[]): Transfer[] {
  const owe = bills.filter((b) => b.net < 0).map((b) => ({ id: b.playerId, left: -b.net }));
  const get = bills.filter((b) => b.net > 0).map((b) => ({ id: b.playerId, left: b.net }));
  owe.sort((a, b) => b.left - a.left);
  get.sort((a, b) => b.left - a.left);
  const out = new Map<string, Transfer>();
  const add = (from: PlayerId, to: PlayerId, amount: number) => {
    if (amount <= 1e-9 || from === to) return;
    const key = `${from}>${to}`;
    const t = out.get(key);
    if (t) t.amount += amount;
    else out.set(key, { from, to, amount });
  };

  for (const d of owe) {
    for (const c of get) {
      if (d.left <= 1e-9) break;
      const x = Math.min(d.left, c.left);
      if (x <= 1e-9) continue;
      add(d.id, c.id, x);
      d.left -= x;
      c.left -= x;
    }
  }
  const topPayer = bills.filter((b) => b.paid > 0).sort((a, b) => b.paid - a.paid)[0];
  if (topPayer) for (const d of owe) add(d.id, topPayer.playerId, d.left);
  return [...out.values()].map((t) => ({ ...t, amount: Math.round(t.amount * 100) / 100 }));
}
