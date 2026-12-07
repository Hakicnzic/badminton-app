import { describe, expect, it } from "vitest";
import { History, historyFromMatches, pairKey } from "./history";
import { assignTeams, firstOpenRound, planSchedule, roundsFor } from "./scheduler";
import { createRng } from "./random";
import type { Participant, Round } from "./types";

const ids = (n: number, prefix = "p") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const everyone = (players: string[], joinedRound = 0): Participant[] =>
  players.map((playerId) => ({ playerId, active: true, joinedRound }));
const allMatches = (rounds: Round[]) => rounds.flatMap((r) => r.matches);

function partnerCounts(rounds: Round[]) {
  return historyFromMatches(allMatches(rounds)).partner;
}

function expectValidRounds(rounds: Round[], courts: number) {
  for (const r of rounds) {
    const seen = r.matches.flatMap((m) => [...m.teamA, ...m.teamB]).concat(r.resting);
    expect(new Set(seen).size).toBe(seen.length); // nobody twice in one round
    expect(r.matches.length).toBeLessThanOrEqual(courts);
  }
}

describe("roundsFor", () => {
  it("turns hours into games", () => {
    expect(roundsFor(180, 15)).toBe(12);
    expect(roundsFor(120, 20)).toBe(6);
    expect(roundsFor(50, 15)).toBe(3);
  });
});

describe("assignTeams", () => {
  it("avoids a partner pair seen before when it can", () => {
    const h = new History();
    h.addMatch({ teamA: ["a", "b"], teamB: ["c", "d"] });
    const { matches, cost } = assignTeams(["a", "b", "c", "d"], h, createRng(1));
    const [a0, a1, b0, b1] = matches[0];
    expect(pairKey(a0, a1)).not.toBe(pairKey("a", "b"));
    expect(pairKey(b0, b1)).not.toBe(pairKey("a", "b"));
    expect(cost).toBeLessThan(1_000_000);
  });

  it("puts partners ahead of opponents", () => {
    // a+b have been partners once; a and c have faced each other many times.
    const h = new History();
    h.addMatch({ teamA: ["a", "b"], teamB: ["x", "y"] });
    for (let i = 0; i < 5; i++) h.addMatch({ teamA: ["a", "x"], teamB: ["c", "y"] });
    const { matches } = assignTeams(["a", "b", "c", "d"], h, createRng(2));
    const [a0, a1, b0, b1] = matches[0];
    const pairs = [pairKey(a0, a1), pairKey(b0, b1)];
    expect(pairs).not.toContain(pairKey("a", "b"));
  });
});

describe("planSchedule", () => {
  it("8 players, 2 courts, 7 rounds: every partner is new", () => {
    const players = ids(8);
    const rounds = planSchedule({ totalRounds: 7, courts: 2, participants: everyone(players), seed: 42 });
    expect(rounds).toHaveLength(7);
    expectValidRounds(rounds, 2);
    for (const c of partnerCounts(rounds).values()) expect(c).toBe(1);
  });

  it("8 players, 2 courts, 3 hours (12 rounds): partner repeats spread evenly", () => {
    const players = ids(8);
    const rounds = planSchedule({ totalRounds: 12, courts: 2, participants: everyone(players), seed: 7 });
    expect(rounds).toHaveLength(12);
    const partner = partnerCounts(rounds);
    for (const p of players) {
      const counts = players.filter((q) => q !== p).map((q) => partner.get(pairKey(p, q)) ?? 0);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  it("10 players, 2 courts: games are even and nobody rests twice in a row", () => {
    const players = ids(10);
    const rounds = planSchedule({ totalRounds: 10, courts: 2, participants: everyone(players), seed: 3 });
    const h = historyFromMatches(allMatches(rounds));
    const games = players.map((p) => h.gamesOf(p));
    expect(Math.max(...games) - Math.min(...games)).toBeLessThanOrEqual(1);
    for (let i = 1; i < rounds.length; i++) {
      for (const p of rounds[i].resting) expect(rounds[i - 1].resting).not.toContain(p);
    }
    // 10 players means 45 possible pairs; 10 rounds use 40 partner slots, all distinct.
    for (const c of partnerCounts(rounds).values()) expect(c).toBe(1);
  });

  it("uses fewer courts when there are not enough players", () => {
    const rounds = planSchedule({ totalRounds: 3, courts: 3, participants: everyone(ids(6)), seed: 1 });
    for (const r of rounds) {
      expect(r.matches).toHaveLength(1);
      expect(r.resting).toHaveLength(2);
    }
  });

  it("replans after late arrivals and an extra court, keeping played games", () => {
    const players = ids(8);
    let rounds = planSchedule({ totalRounds: 12, courts: 2, participants: everyone(players), seed: 11 });

    // First 4 rounds were played.
    rounds = rounds.map((r) => (r.index < 4 ? { ...r, matches: r.matches.map((m) => ({ ...m, played: true })) } : r));
    const before = JSON.stringify(rounds.slice(0, 4));
    expect(firstOpenRound(rounds)).toBe(4);

    // 4 more friends show up and a third court opens.
    const late = ids(4, "late");
    const participants = [...everyone(players), ...everyone(late, 4)];
    const replanned = planSchedule({
      totalRounds: 12,
      courts: 3,
      participants,
      existingRounds: rounds,
      seed: 12,
    });

    expect(replanned).toHaveLength(12);
    expect(JSON.stringify(replanned.slice(0, 4))).toBe(before);
    expectValidRounds(replanned, 3);
    for (const r of replanned.slice(4)) {
      expect(r.matches).toHaveLength(3);
      expect(r.resting).toHaveLength(0);
    }
    // Late players never appear before they arrived.
    for (const r of replanned.slice(0, 4)) {
      const inRound = r.matches.flatMap((m) => [...m.teamA, ...m.teamB]);
      for (const p of late) expect(inRound).not.toContain(p);
    }

    // Round 5 should pair nobody who already partnered in rounds 1-4.
    const playedPartners = partnerCounts(rounds.slice(0, 4));
    for (const m of replanned[4].matches) {
      expect(playedPartners.get(pairKey(m.teamA[0], m.teamA[1])) ?? 0).toBe(0);
      expect(playedPartners.get(pairKey(m.teamB[0], m.teamB[1])) ?? 0).toBe(0);
    }
  });

  it("keeps a single played game inside a partly played round", () => {
    const players = ids(8);
    const rounds = planSchedule({ totalRounds: 4, courts: 2, participants: everyone(players), seed: 5 });
    const playedMatch = { ...rounds[0].matches[0], played: true };
    rounds[0] = { ...rounds[0], matches: [playedMatch, rounds[0].matches[1]] };

    const replanned = planSchedule({
      totalRounds: 4,
      courts: 2,
      participants: everyone(players),
      existingRounds: rounds,
      seed: 6,
    });
    expect(replanned[0].matches.find((m) => m.played)).toEqual(playedMatch);
    expectValidRounds(replanned, 2);
  });

  it("drops players who checked out from games not yet played", () => {
    const players = ids(9);
    const participants = everyone(players);
    participants[0] = { ...participants[0], active: false };
    const rounds = planSchedule({ totalRounds: 5, courts: 2, participants, seed: 9 });
    for (const r of rounds) {
      const all = r.matches.flatMap((m) => [...m.teamA, ...m.teamB]).concat(r.resting);
      expect(all).not.toContain("p1");
    }
  });
});
