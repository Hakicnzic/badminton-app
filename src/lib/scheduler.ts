import { History, repeatScore } from "./history";
import { createRng, randomId, shuffle } from "./random";
import type { Match, Participant, PlayerId, Round } from "./types";

/**
 * Cost of one game. Partner repeats always outweigh opponent repeats:
 * any reduction in partner cost beats any amount of opponent cost.
 * Squared counts spread repeats evenly instead of piling them on one pair.
 */
const PARTNER_WEIGHT = 1_000_000;

export interface PlanInput {
  totalRounds: number;
  courts: number;
  participants: Participant[];
  /** Current schedule. Games marked played are kept exactly as they are. */
  existingRounds?: Round[];
  /** Played games from earlier sessions, counted with `priorWeight`. */
  priorMatches?: Pick<Match, "teamA" | "teamB">[];
  priorWeight?: number;
  seed?: number;
  /** Whole-schedule attempts; the best one is kept. */
  attempts?: number;
}

export function roundsFor(durationMinutes: number, minutesPerGame: number): number {
  if (minutesPerGame <= 0) return 0;
  return Math.max(0, Math.floor(durationMinutes / minutesPerGame));
}

/** A game that must not be changed: already played, or being played now. */
export function isLocked(m: Match): boolean {
  return m.played || !!m.playing;
}

/**
 * True when a game on court still has players who are also in a not-yet-started
 * game of the next round on another court (that court can't start yet).
 */
export function hasCourtConflict(rounds: Round[]): boolean {
  for (let i = 0; i + 1 < rounds.length; i++) {
    const live = rounds[i].matches.filter((m) => m.playing && !m.played);
    if (live.length === 0) continue;
    const onCourt = new Set(live.flatMap((m) => [...m.teamA, ...m.teamB]));
    const busyCourts = new Set(live.map((m) => m.court));
    for (const m of rounds[i + 1].matches) {
      if (isLocked(m) || busyCourts.has(m.court)) continue;
      if ([...m.teamA, ...m.teamB].some((p) => onCourt.has(p))) return true;
    }
  }
  return false;
}

/** How many leading rounds are fully played. */
export function playedRoundCount(rounds: Round[]): number {
  let n = 0;
  for (const r of rounds) {
    if (r.matches.length > 0 && r.matches.every((m) => m.played)) n++;
    else break;
  }
  return n;
}

/** Index of the first round that still has a game not marked played. */
export function firstOpenRound(rounds: Round[]): number {
  const i = rounds.findIndex((r) => r.matches.length === 0 || r.matches.some((m) => !m.played));
  return i === -1 ? rounds.length : i;
}

/** Last round index holding a played or in-progress game, or -1. */
function lastPlayedRound(rounds: Round[]): number {
  for (let i = rounds.length - 1; i >= 0; i--) {
    if (rounds[i].matches.some(isLocked)) return i;
  }
  return -1;
}

function matchCost(h: History, a0: PlayerId, a1: PlayerId, b0: PlayerId, b1: PlayerId): number {
  const pa = h.partnerCount(a0, a1);
  const pb = h.partnerCount(b0, b1);
  const o =
    h.opponentCount(a0, b0) ** 2 +
    h.opponentCount(a0, b1) ** 2 +
    h.opponentCount(a1, b0) ** 2 +
    h.opponentCount(a1, b1) ** 2;
  return PARTNER_WEIGHT * (pa * pa + pb * pb) + o;
}

function slotCost(h: History, pos: PlayerId[], m: number): number {
  const i = m * 4;
  return matchCost(h, pos[i], pos[i + 1], pos[i + 2], pos[i + 3]);
}

/**
 * Split `players` (a multiple of 4) into games of 2 vs 2 with the lowest cost.
 * Random starts + hill climbing by swapping any two players.
 */
export function assignTeams(
  players: PlayerId[],
  h: History,
  rng: () => number,
  restarts = 8,
): { matches: [PlayerId, PlayerId, PlayerId, PlayerId][]; cost: number } {
  const k = Math.floor(players.length / 4);
  if (k === 0) return { matches: [], cost: 0 };

  let best: PlayerId[] = [];
  let bestCost = Infinity;

  for (let r = 0; r < restarts; r++) {
    const pos = shuffle(players.slice(0, k * 4), rng);
    const costs = Array.from({ length: k }, (_, m) => slotCost(h, pos, m));
    let total = costs.reduce((a, b) => a + b, 0);

    let improved = true;
    while (improved) {
      improved = false;
      const n = pos.length;
      // Visit swaps in a random order so ties don't always resolve the same way.
      const order = shuffle(Array.from({ length: n }, (_, i) => i), rng);
      for (let x = 0; x < n; x++) {
        for (let y = x + 1; y < n; y++) {
          const i = order[x];
          const j = order[y];
          const mi = Math.floor(i / 4);
          const mj = Math.floor(j / 4);
          // Swapping within the same team changes nothing.
          if (mi === mj && Math.floor((i % 4) / 2) === Math.floor((j % 4) / 2)) continue;
          [pos[i], pos[j]] = [pos[j], pos[i]];
          const ci = slotCost(h, pos, mi);
          const cj = mi === mj ? ci : slotCost(h, pos, mj);
          const before = mi === mj ? costs[mi] : costs[mi] + costs[mj];
          const after = mi === mj ? ci : ci + cj;
          if (after < before) {
            costs[mi] = ci;
            costs[mj] = cj;
            total += after - before;
            improved = true;
          } else {
            [pos[i], pos[j]] = [pos[j], pos[i]];
          }
        }
      }
    }

    if (total < bestCost) {
      bestCost = total;
      best = pos.slice();
      if (bestCost === 0) break;
    }
  }

  const matches: [PlayerId, PlayerId, PlayerId, PlayerId][] = [];
  for (let m = 0; m < k; m++) {
    const i = m * 4;
    matches.push([best[i], best[i + 1], best[i + 2], best[i + 3]]);
  }
  return { matches, cost: bestCost };
}

interface Fairness {
  /** Expected games so far minus games actually played. Higher = owed a game. */
  deficit: Map<PlayerId, number>;
  restedLast: Set<PlayerId>;
}

/** Choose who plays this round: whoever is most owed a game, then who rested last round. */
function pickPlayers(
  pool: PlayerId[],
  slots: number,
  fair: Fairness,
  rng: () => number,
): { playing: PlayerId[]; resting: PlayerId[] } {
  const tiebreak = new Map(pool.map((p) => [p, rng()]));
  const sorted = pool.slice().sort((a, b) => {
    const d = (fair.deficit.get(b) ?? 0) - (fair.deficit.get(a) ?? 0);
    if (Math.abs(d) > 1e-9) return d;
    const r = Number(fair.restedLast.has(b)) - Number(fair.restedLast.has(a));
    if (r !== 0) return r;
    return tiebreak.get(a)! - tiebreak.get(b)!;
  });
  return { playing: sorted.slice(0, slots), resting: sorted.slice(slots) };
}

function updateFairness(fair: Fairness, pool: PlayerId[], playing: Set<PlayerId>): void {
  if (pool.length === 0) return;
  const share = playing.size / pool.length;
  fair.restedLast = new Set();
  for (const p of pool) {
    const owed = (fair.deficit.get(p) ?? 0) + share - (playing.has(p) ? 1 : 0);
    fair.deficit.set(p, owed);
    if (!playing.has(p)) fair.restedLast.add(p);
  }
}

interface Attempt {
  rounds: Round[];
  score: [number, number, number];
}

function planOnce(input: PlanInput, rng: () => number, base: History): Attempt {
  const existing = input.existingRounds ?? [];
  const h = base.clone();
  const fair: Fairness = { deficit: new Map(), restedLast: new Set() };
  const roundCount = Math.max(input.totalRounds, lastPlayedRound(existing) + 1);
  const courts = Math.max(0, Math.floor(input.courts));
  const rounds: Round[] = [];

  // Played and in-progress games anywhere in the schedule count as history from the start.
  for (const r of existing) for (const m of r.matches) if (isLocked(m)) h.addMatch(m);

  // Games from the previous round that are still on court. The other courts start
  // their next game without those players; the busy court's next game may use them,
  // since it only starts once that court is free.
  let stillOnCourt = new Set<PlayerId>();
  let busyCourts = new Set<number>();
  const carryOver = (matches: Match[]) => {
    const live = matches.filter((m) => m.playing && !m.played);
    stillOnCourt = new Set(live.flatMap((m) => [...m.teamA, ...m.teamB]));
    busyCourts = new Set(live.map((m) => m.court));
  };

  const makeGames = (players: PlayerId[], courtNumbers: number[]): Match[] => {
    const { matches: groups } = assignTeams(players, h, rng, players.length <= 8 ? 12 : 6);
    const made: Match[] = groups.map((g, i) => ({
      id: randomId(rng),
      court: courtNumbers[i],
      teamA: [g[0], g[1]],
      teamB: [g[2], g[3]],
      played: false,
    }));
    for (const m of made) h.addMatch(m);
    return made;
  };

  for (let ri = 0; ri < roundCount; ri++) {
    const old = existing[ri];
    const fixed = old ? old.matches.filter(isLocked) : [];

    if (old && old.matches.length > 0 && fixed.length === old.matches.length) {
      // Every game in this round is played or on court: keep it as is.
      rounds.push(old);
      const playing = new Set(fixed.flatMap((m) => [...m.teamA, ...m.teamB]));
      updateFairness(fair, [...playing, ...old.resting], playing);
      carryOver(fixed);
      continue;
    }

    const busy = new Set(fixed.flatMap((m) => [...m.teamA, ...m.teamB]));
    const pool = input.participants
      .filter((p) => p.active && p.joinedRound <= ri && !busy.has(p.playerId))
      .map((p) => p.playerId);
    const usedCourts = new Set(fixed.map((m) => m.court));
    const open = Array.from({ length: courts }, (_, i) => i + 1).filter((c) => !usedCourts.has(c));
    const freeNow = open.filter((c) => !busyCourts.has(c));
    const freeLater = open.filter((c) => busyCourts.has(c));

    // Courts that are free now: nobody who is still on court.
    const ready = pool.filter((p) => !stillOnCourt.has(p));
    const first = pickPlayers(ready, Math.min(freeNow.length, Math.floor(ready.length / 4)) * 4, fair, rng);
    const freshNow = makeGames(first.playing, freeNow);

    // Courts still busy: anyone left, including the players finishing there.
    const rest = [...first.resting, ...pool.filter((p) => stillOnCourt.has(p))];
    const second = pickPlayers(rest, Math.min(freeLater.length, Math.floor(rest.length / 4)) * 4, fair, rng);
    const freshLater = makeGames(second.playing, freeLater);

    const playingSet = new Set([...busy, ...first.playing, ...second.playing]);
    updateFairness(fair, [...busy, ...pool], playingSet);
    carryOver(fixed);

    rounds.push({
      index: ri,
      matches: [...fixed, ...freshNow, ...freshLater].sort((a, b) => a.court - b.court),
      resting: second.resting,
    });
  }

  // Lower is better: partner repeats, then opponent repeats, then uneven game counts.
  const gameCounts = input.participants.map((p) => h.gamesOf(p.playerId));
  const spread = gameCounts.length ? Math.max(...gameCounts) - Math.min(...gameCounts) : 0;
  return { rounds, score: [repeatScore(h.partner), repeatScore(h.opponent), spread] };
}

function better(a: Attempt["score"], b: Attempt["score"]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] < b[i];
  }
  return false;
}

/**
 * Make (or remake) the whole schedule. Games marked played or playing in `existingRounds`
 * stay where they are and count as history; everything else is planned afresh.
 */
export function planSchedule(input: PlanInput): Round[] {
  const rng = createRng(input.seed ?? Date.now());
  const base = new History();
  const w = input.priorWeight ?? 0.5;
  for (const m of input.priorMatches ?? []) base.addMatch(m, w, false);

  const n = input.participants.filter((p) => p.active).length;
  const attempts = input.attempts ?? (n <= 12 ? 40 : n <= 24 ? 20 : 10);

  let best: Attempt | null = null;
  for (let a = 0; a < attempts; a++) {
    const attempt = planOnce(input, rng, base);
    if (!best || better(attempt.score, best.score)) best = attempt;
  }
  return best ? best.rounds : [];
}
