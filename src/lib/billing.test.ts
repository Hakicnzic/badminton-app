import { describe, expect, it } from "vitest";
import { arrivalHourNow, billedEnd, billedStart, computeBill, leaveHourNow, parseTime, settle } from "./billing";
import type { Session } from "./types";

const t = parseTime;
const S = t("18:00");
const E = t("21:00");

describe("billed hours", () => {
  it("arrival: up to 10 minutes early counts as the next hour, up to :49 counts as that hour", () => {
    expect(billedStart(t("17:40"), S, E)).toBe(t("18:00"));
    expect(billedStart(t("18:50"), S, E)).toBe(t("19:00"));
    expect(billedStart(t("18:49"), S, E)).toBe(t("18:00"));
    expect(billedStart(t("19:10"), S, E)).toBe(t("19:00"));
    expect(billedStart(t("19:30"), S, E)).toBe(t("19:00"));
    expect(billedStart(t("19:49"), S, E)).toBe(t("19:00"));
    expect(billedStart(t("20:55"), S, E)).toBe(t("21:00"));
  });

  it("leaving: up to 10 minutes past the hour rounds down, more counts the whole hour", () => {
    expect(billedEnd(t("20:05"), S, E)).toBe(t("20:00"));
    expect(billedEnd(t("20:10"), S, E)).toBe(t("20:00"));
    expect(billedEnd(t("20:11"), S, E)).toBe(t("21:00"));
    expect(billedEnd(t("20:30"), S, E)).toBe(t("21:00"));
    expect(billedEnd(t("21:30"), S, E)).toBe(t("21:00"));
  });

  it("handles sessions that run past midnight", () => {
    const s = t("22:00");
    const e = s + 180; // 01:00
    expect(billedStart(t("23:52"), s, e)).toBe(t("00:00") + 1440);
    expect(billedEnd(t("00:20"), s, e)).toBe(t("01:00") + 1440);
  });
});

function session(partial: Partial<Session>): Session {
  return {
    id: "s",
    name: "test",
    createdAt: "",
    courts: 2,
    startTime: "18:00",
    minutesPerGame: 15,
    durationMinutes: 180,
    totalRounds: 12,
    participants: [],
    rounds: [],
    useGlobalHistory: false,
    ...partial,
  };
}

describe("computeBill", () => {
  it("splits court cost hour by hour and shuttles equally", () => {
    // 4 people all evening, 2 more from 19:00 (one arrived 18:50, one 19:10).
    const participants = [
      ...["a", "b", "c", "d"].map((id) => ({ playerId: id, active: true, joinedRound: 0, arrivedAt: "17:55" })),
      { playerId: "e", active: true, joinedRound: 4, arrivedAt: "18:50" },
      { playerId: "f", active: true, joinedRound: 4, arrivedAt: "19:10" },
    ];
    const bill = computeBill(
      session({
        participants,
        expenses: [
          { id: "1", kind: "court", payerId: "a", amount: 600 }, // 200 per hour
          { id: "2", kind: "shuttle", payerId: "b", quantity: 1, unit: "tube", unitPrice: 840 }, // 12 shuttles
        ],
      }),
    );
    const by = (id: string) => bill.people.find((p) => p.playerId === id)!;
    expect(bill.shuttles).toBe(12);
    expect(by("e").hours).toBe(2);
    expect(by("f").hours).toBe(2);
    // 18-19: 200/4 = 50; 19-21: 200/6 each hour = 33.33 x 2
    expect(by("a").court).toBeCloseTo(50 + 400 / 6);
    expect(by("e").court).toBeCloseTo(400 / 6);
    expect(by("a").shuttle).toBeCloseTo(140);
    const total = bill.people.reduce((s, p) => s + p.total, 0);
    expect(total).toBeCloseTo(1440);
    expect(by("a").due).toBe(Math.ceil(50 + 400 / 6 + 140));
  });

  it("charges someone who left early only for their hours", () => {
    const participants = [
      { playerId: "a", active: true, joinedRound: 0 },
      { playerId: "b", active: false, joinedRound: 0, leftAt: "19:05" },
    ];
    const bill = computeBill(session({ participants, expenses: [{ id: "1", kind: "court", amount: 300 }] }));
    const b = bill.people.find((p) => p.playerId === "b")!;
    expect(b.hours).toBe(1);
    expect(b.court).toBeCloseTo(50); // 18-19 shared by two
    expect(bill.people.find((p) => p.playerId === "a")!.court).toBeCloseTo(250);
  });
});

describe("settle", () => {
  it("pays the payers back, leftover rounding goes to the biggest payer", () => {
    const transfers = settle([
      { playerId: "a", paid: 600, net: 600 - 257 },
      { playerId: "b", paid: 840, net: 840 - 257 },
      { playerId: "c", paid: 0, net: -257 },
      { playerId: "d", paid: 0, net: -257 },
      { playerId: "e", paid: 0, net: -207 },
      { playerId: "f", paid: 0, net: -207 },
    ]);
    const received = (id: string) => transfers.filter((x) => x.to === id).reduce((s, x) => s + x.amount, 0);
    const sent = (id: string) => transfers.filter((x) => x.from === id).reduce((s, x) => s + x.amount, 0);
    expect(received("a")).toBeCloseTo(343);
    // Debts total 928, credits 926: the 2 baht of rounding goes to the biggest payer.
    expect(received("b")).toBeCloseTo(585);
    for (const id of ["c", "d"]) expect(sent(id)).toBeCloseTo(257);
    for (const id of ["e", "f"]) expect(sent(id)).toBeCloseTo(207);
  });
});

describe("times outside the session", () => {
  it("treats a check-in far from the session (05:12 for 18-22.30) as arriving at the start", () => {
    const bill = computeBill(
      session({
        durationMinutes: 270,
        participants: [{ playerId: "a", active: true, joinedRound: 0, arrivedAt: "05:12" }],
      }),
    );
    expect(bill.people[0].from).toBe(t("18:00"));
    expect(bill.people[0].hours).toBe(4.5);
  });

  it("records check-in hours rounded, and the start when outside the window", () => {
    const s = session({});
    const at = (h: number, m: number) => new Date(2026, 0, 1, h, m);
    expect(arrivalHourNow(s, at(18, 50))).toBe("19:00");
    expect(arrivalHourNow(s, at(19, 30))).toBe("19:00");
    expect(arrivalHourNow(s, at(5, 12))).toBe("18:00");
    // Early birds count from the start.
    expect(arrivalHourNow(s, at(17, 0))).toBe("18:00");
    expect(arrivalHourNow(s, at(16, 30))).toBe("18:00");
    expect(leaveHourNow(s, at(20, 5))).toBe("20:00");
    expect(leaveHourNow(s, at(5, 12))).toBeUndefined();
  });
});

