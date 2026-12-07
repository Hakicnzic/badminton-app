import { describe, expect, it } from "vitest";
import { computeBill } from "./billing";
import { courtsByRound, fromBookings, maxCourts } from "./courts";
import { planSchedule } from "./scheduler";
import type { CourtBooking, Participant, Session } from "./types";

const b = (court: number, start: string, end: string): CourtBooking => ({ id: `${court}${start}`, court, start, end });

function session(bookings: CourtBooking[], participants: Participant[] = []): Session {
  const base = {
    id: "s",
    name: "t",
    createdAt: "",
    minutesPerGame: 30,
    participants,
    rounds: [],
    useGlobalHistory: false,
  };
  return { ...base, ...fromBookings(base, bookings) } as Session;
}

describe("court bookings", () => {
  it("court 1 18-20 and court 2 19-21: courts per round follow the bookings", () => {
    const s = session([b(1, "18:00", "20:00"), b(2, "19:00", "21:00")]);
    expect(s.startTime).toBe("18:00");
    expect(s.durationMinutes).toBe(180);
    expect(s.totalRounds).toBe(6);
    expect(s.courts).toBe(2);
    expect(courtsByRound(s, 6)).toEqual([[1], [1], [1, 2], [1, 2], [2], [2]]);
  });

  it("adding a court later (2 courts 20-22, +1 court 22-23) extends the session", () => {
    let s = session([b(1, "20:00", "22:00"), b(2, "20:00", "22:00")]);
    expect(s.totalRounds).toBe(4);
    s = { ...s, ...fromBookings(s, [...s.bookings!, b(3, "22:00", "23:00")]) };
    expect(s.durationMinutes).toBe(180);
    expect(s.totalRounds).toBe(4); // booking more keeps the round count; rounds are added by hand
    expect(courtsByRound(s, 6)).toEqual([[1, 2], [1, 2], [1, 2], [1, 2], [3], [3]]);
    expect(maxCourts(s.bookings!)).toBe(2);
  });

  it("handles bookings past midnight", () => {
    const s = session([b(1, "22:00", "00:00"), b(2, "23:00", "01:00")]);
    expect(s.durationMinutes).toBe(180);
    expect(courtsByRound(s, 6)).toEqual([[1], [1], [1, 2], [1, 2], [2], [2]]);
  });

  it("the planner only uses the courts booked in each round", () => {
    const s = session([b(1, "18:00", "20:00"), b(2, "19:00", "21:00")]);
    const participants = Array.from({ length: 8 }, (_, i) => ({ playerId: `p${i}`, active: true, joinedRound: 0 }));
    const rounds = planSchedule({
      totalRounds: 6,
      courts: 2,
      participants,
      courtsByRound: courtsByRound(s, 6),
      seed: 3,
    });
    expect(rounds.map((r) => r.matches.map((m) => m.court))).toEqual([[1], [1], [1, 2], [1, 2], [2], [2]]);
  });

  it("bills each hour for the courts booked in it", () => {
    // Court-hours: 18-19: 1, 19-20: 2, 20-21: 1 → 4 court-hours, 800 baht = 200 each.
    const everyone = ["a", "b", "c", "d"].map((id) => ({ playerId: id, active: true, joinedRound: 0 }));
    const late = { playerId: "e", active: true, joinedRound: 2, arrivedAt: "19:00" };
    const s = {
      ...session([b(1, "18:00", "20:00"), b(2, "19:00", "21:00")], [...everyone, late]),
      expenses: [{ id: "x", kind: "court" as const, amount: 800 }],
    };
    const bill = computeBill(s);
    const by = (id: string) => bill.people.find((p) => p.playerId === id)!;
    // a: 200/4 + 400/5 + 200/5 = 50 + 80 + 40
    expect(by("a").court).toBeCloseTo(170);
    expect(by("e").court).toBeCloseTo(120);
    expect(bill.people.reduce((sum, p) => sum + p.court, 0)).toBeCloseTo(800);
  });
});
