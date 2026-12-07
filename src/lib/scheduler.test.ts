import { describe, expect, it } from "vitest";
import { History, historyFromMatches, pairKey } from "./history";
import { assignTeams, firstOpenRound, planSchedule, repairMatch, rerollGames, roundsFor } from "./scheduler";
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

  it("keeps a game still on court and starts the free courts without its players", () => {
    const players = "abcdefghijklmno".split("");
    let rounds = planSchedule({ totalRounds: 5, courts: 3, participants: everyone(players), seed: 21 });
    // Courts 1-2 of round 1 are done; court 3 is still playing.
    rounds = rounds.map((r) =>
      r.index === 0
        ? { ...r, matches: r.matches.map((m) => (m.court < 3 ? { ...m, played: true } : { ...m, playing: true })) }
        : r,
    );
    const onCourt = rounds[0].matches[2];
    const stillPlaying = [...onCourt.teamA, ...onCourt.teamB];

    const replanned = planSchedule({
      totalRounds: 5,
      courts: 3,
      participants: everyone(players),
      existingRounds: rounds,
      seed: 22,
    });
    expect(replanned[0]).toEqual(rounds[0]);
    // Courts 1-2 start right away, so nobody still on court 3 is in those games.
    const freeCourtGames = replanned[1].matches.filter((m) => m.court !== onCourt.court);
    expect(freeCourtGames).toHaveLength(2);
    for (const m of freeCourtGames) for (const p of stillPlaying) expect([...m.teamA, ...m.teamB]).not.toContain(p);
    // Court 3 still gets its next game for when it frees up.
    expect(replanned[1].matches).toHaveLength(3);
    // The game on court counts as history: its pairs are not repeated in round 2.
    for (const m of replanned[1].matches) {
      for (const team of [m.teamA, m.teamB]) {
        expect(pairKey(...team)).not.toBe(pairKey(...onCourt.teamA));
        expect(pairKey(...team)).not.toBe(pairKey(...onCourt.teamB));
      }
    }
    expectValidRounds(replanned, 3);
  });

  it("refills a court whose game was cancelled in a partly played round", () => {
    const players = ids(11);
    let rounds = planSchedule({ totalRounds: 3, courts: 2, participants: everyone(players), seed: 31 });
    rounds = rounds.map((r) =>
      r.index === 0 ? { ...r, matches: [{ ...r.matches[0], played: true }, r.matches[1]] } : r,
    );
    const replanned = planSchedule({
      totalRounds: 3,
      courts: 2,
      participants: everyone(players),
      existingRounds: rounds,
      seed: 32,
    });
    expect(replanned[0].matches).toHaveLength(2);
    expect(replanned[0].matches[0]).toEqual(rounds[0].matches[0]);
    expect(replanned[0].matches[1].played).toBe(false);
    expectValidRounds(replanned, 2);
  });

  it("keeps a locked pair on the same team, playing and resting together", () => {
    const players = ids(10);
    const lockedPairs: [string, string][] = [["p1", "p2"]];
    const rounds = planSchedule({ totalRounds: 10, courts: 2, participants: everyone(players), lockedPairs, seed: 41 });
    expectValidRounds(rounds, 2);
    for (const r of rounds) {
      const teams = r.matches.flatMap((m) => [m.teamA, m.teamB]);
      const t1 = teams.find((t) => t.includes("p1"));
      const t2 = teams.find((t) => t.includes("p2"));
      expect(t1).toBe(t2); // same team, or both resting
    }
    const partner = partnerCounts(rounds);
    // The other 8 have 28 possible pairs for 30 team slots, so at most a repeat or two.
    for (const [key, c] of partner) if (key !== pairKey("p1", "p2")) expect(c).toBeLessThanOrEqual(2);
    const h = historyFromMatches(allMatches(rounds));
    const games = players.map((p) => h.gamesOf(p));
    expect(Math.max(...games) - Math.min(...games)).toBeLessThanOrEqual(2);
  });

  it("applies a lock added mid-session to the games not played yet", () => {
    const players = ids(8);
    let rounds = planSchedule({ totalRounds: 8, courts: 2, participants: everyone(players), seed: 51 });
    rounds = rounds.map((r) => (r.index < 3 ? { ...r, matches: r.matches.map((m) => ({ ...m, played: true })) } : r));
    const replanned = planSchedule({
      totalRounds: 8,
      courts: 2,
      participants: everyone(players),
      existingRounds: rounds,
      lockedPairs: [["p3", "p7"]],
      seed: 52,
    });
    expect(replanned.slice(0, 3)).toEqual(rounds.slice(0, 3));
    for (const r of replanned.slice(3)) {
      const teams = r.matches.flatMap((m) => [m.teamA, m.teamB]);
      expect(teams.find((t) => t.includes("p3"))).toContain("p7");
    }
  });

  it("plays a locked player as a single when their partner is not here", () => {
    const participants = everyone(ids(8));
    participants[1] = { ...participants[1], active: false }; // p2 left
    const rounds = planSchedule({ totalRounds: 4, courts: 1, participants, lockedPairs: [["p1", "p2"]], seed: 61 });
    expect(allMatches(rounds).some((m) => [...m.teamA, ...m.teamB].includes("p1"))).toBe(true);
  });

  it("จับคู่ใหม่ re-pairs only that game, with the same four players", () => {
    const rounds = planSchedule({ totalRounds: 4, courts: 2, participants: everyone(ids(10)), seed: 71 });
    const target = rounds[0].matches[0];
    const fresh = repairMatch(rounds, target.id)!;
    const four = (m: { teamA: string[]; teamB: string[] }) => [...m.teamA, ...m.teamB].sort();
    expect(four(fresh)).toEqual(four(target));
    expect(pairKey(...fresh.teamA)).not.toBe(pairKey(...target.teamA));
    expect(pairKey(...fresh.teamA)).not.toBe(pairKey(...target.teamB));
    expect(fresh.id).toBe(target.id);
    expect(fresh.court).toBe(target.court);
  });

  it("จับคู่ใหม่ keeps a locked pair together (no other split possible)", () => {
    const rounds = planSchedule({
      totalRounds: 2,
      courts: 1,
      participants: everyone(ids(4)),
      lockedPairs: [["p1", "p2"]],
      seed: 72,
    });
    expect(repairMatch(rounds, rounds[0].matches[0].id, [["p1", "p2"]])).toBeNull();
  });

  it("สุ่มคู่ใหม่ on one court brings in resting players; other courts stay", () => {
    const players = ids(16);
    const rounds = planSchedule({ totalRounds: 3, courts: 3, participants: everyone(players), seed: 81 });
    const r0 = rounds[0];
    const target = r0.matches[0];
    const before = [...target.teamA, ...target.teamB];
    const next = rerollGames(rounds, 0, [target.id], new Set(players), "fresh", createRng(1))!;
    const remade = next.matches.find((m) => m.id === target.id)!;
    for (const p of before) expect([...remade.teamA, ...remade.teamB]).not.toContain(p);
    expect(next.matches.slice(1)).toEqual(r0.matches.slice(1));
    for (const p of before) expect(next.resting).toContain(p);
    expectValidRounds([next], 3);
  });

  it("สุ่มคู่ใหม่ uses the court's own players when too few are resting", () => {
    const players = ids(9); // 2 courts → 1 resting
    const rounds = planSchedule({ totalRounds: 2, courts: 2, participants: everyone(players), seed: 82 });
    const target = rounds[0].matches[0];
    const next = rerollGames(rounds, 0, [target.id], new Set(players), "fresh", createRng(2))!;
    const remade = next.matches.find((m) => m.id === target.id)!;
    expect([...remade.teamA, ...remade.teamB]).toContain(rounds[0].resting[0]);
    expectValidRounds([next], 2);
  });

  it("สุ่มใหม่ทั้งรอบ redraws unplayed games and keeps played ones", () => {
    const players = ids(14);
    const rounds = planSchedule({ totalRounds: 2, courts: 3, participants: everyone(players), seed: 83 });
    const played = { ...rounds[0].matches[0], played: true };
    rounds[0] = { ...rounds[0], matches: [played, ...rounds[0].matches.slice(1)] };
    const ids0 = rounds[0].matches.filter((m) => !m.played).map((m) => m.id);
    const next = rerollGames(rounds, 0, ids0, new Set(players), "any", createRng(3))!;
    expect(next.matches[0]).toEqual(played);
    expect(next.matches).toHaveLength(3);
    expectValidRounds([next], 3);
  });

  it("สุ่มคู่ใหม่ always takes the resting players with the fewest games first", () => {
    // p1-p3 played round 1; in round 2 they rest with p9-p12, who haven't played yet.
    const m = (id: string, court: number, p: string[]) => ({
      id,
      court,
      teamA: [p[0], p[1]] as [string, string],
      teamB: [p[2], p[3]] as [string, string],
      played: false,
    });
    const rounds: Round[] = [
      // Everyone was here in round 1; p9-p12 sat out.
      { index: 0, matches: [m("a", 1, ["p1", "p2", "p3", "p4"])], resting: ["p5", "p6", "p7", "p8", "p9", "p10", "p11", "p12"] },
      {
        index: 1,
        matches: [m("b", 1, ["p5", "p6", "p7", "p8"])],
        resting: ["p1", "p2", "p3", "p9", "p10", "p11", "p12"],
      },
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const next = rerollGames(rounds, 1, ["b"], new Set(ids(12)), "fresh", createRng(seed))!;
      const g = next.matches[0];
      expect([...g.teamA, ...g.teamB].sort()).toEqual(["p10", "p11", "p12", "p9"]);
    }
  });

  it("people who came early start level with late arrivals when reshuffling", () => {
    // Only p1-p4 were here for the first hour and played every game; p5-p12 arrive for round 3.
    const m = (id: string, court: number, p: string[]) => ({
      id,
      court,
      teamA: [p[0], p[1]] as [string, string],
      teamB: [p[2], p[3]] as [string, string],
      played: true,
    });
    const rounds: Round[] = [
      { index: 0, matches: [m("a", 1, ["p1", "p2", "p3", "p4"])], resting: [] },
      { index: 1, matches: [m("b", 1, ["p1", "p3", "p2", "p4"])], resting: [] },
      {
        index: 2,
        matches: [{ ...m("c", 1, ["p5", "p6", "p7", "p8"]), played: false }],
        resting: ["p1", "p2", "p3", "p4", "p9", "p10", "p11", "p12"],
      },
    ];
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const next = rerollGames(rounds, 2, ["c"], new Set(ids(12)), "fresh", createRng(seed))!;
      for (const p of [...next.matches[0].teamA, ...next.matches[0].teamB]) seen.add(p);
    }
    // The early four are not held back for the games they played before others came.
    for (const p of ["p1", "p2", "p3", "p4"]) expect(seen).toContain(p);
  });

  it("the planner also lets early arrivals keep playing once others come", () => {
    const early = everyone(ids(4));
    const late = everyone(["q1", "q2", "q3", "q4", "q5", "q6"], 6); // arrive after 6 rounds
    const rounds = planSchedule({ totalRounds: 12, courts: 2, participants: [...early, ...late], seed: 95 });
    const h = historyFromMatches(rounds.slice(6).flatMap((r) => r.matches));
    const games = [...ids(4), "q1", "q2", "q3", "q4", "q5", "q6"].map((p) => h.gamesOf(p));
    // From the moment everyone is here, games are shared evenly.
    expect(Math.max(...games) - Math.min(...games)).toBeLessThanOrEqual(1);
  });

  it("after a round is redrawn, later rounds are re-planned around who played and who rested", () => {
    const players = ids(10);
    const rounds = planSchedule({ totalRounds: 5, courts: 2, participants: everyone(players), seed: 101 });
    // Pretend the reshuffle of round 2 left p9 and p10 resting again, as they did in round 1.
    const g = (id: string, court: number, p: string[]) => ({
      id,
      court,
      teamA: [p[0], p[1]] as [string, string],
      teamB: [p[2], p[3]] as [string, string],
      played: false,
    });
    rounds[0] = { index: 0, matches: [g("x1", 1, ["p1", "p2", "p3", "p4"]), g("x2", 2, ["p5", "p6", "p7", "p8"])], resting: ["p9", "p10"] };
    rounds[1] = { index: 1, matches: [g("y1", 1, ["p1", "p5", "p2", "p6"]), g("y2", 2, ["p3", "p7", "p4", "p8"])], resting: ["p9", "p10"] };
    const replanned = planSchedule({
      totalRounds: 5,
      courts: 2,
      participants: everyone(players),
      existingRounds: rounds,
      keepThrough: 1,
      seed: 102,
    });
    expect(replanned.slice(0, 2)).toEqual(rounds.slice(0, 2));
    const next = replanned[2].matches.flatMap((m) => [...m.teamA, ...m.teamB]);
    expect(next).toContain("p9");
    expect(next).toContain("p10");
    // And the kept round's pairs are not repeated straight away.
    const kept = new Set(rounds[1].matches.flatMap((m) => [pairKey(...m.teamA), pairKey(...m.teamB)]));
    for (const m of replanned[2].matches) {
      expect(kept.has(pairKey(...m.teamA))).toBe(false);
      expect(kept.has(pairKey(...m.teamB))).toBe(false);
    }
  });
});

