import { History, pairKey, repeatScore } from "./history";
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
  /** Court numbers usable in each round (from bookings). Rounds past the list use courts 1..courts. */
  courtsByRound?: number[][];
  /** Keep rounds 0..keepThrough exactly as they are (even unplayed games) and plan only later ones. */
  keepThrough?: number;
  /** Fixed partners: each pair always plays on the same team, and plays or rests together. */
  lockedPairs?: [PlayerId, PlayerId][];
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

/**
 * A new split of the same four players for one game, keeping everything else as is.
 * Picks the split with the fewest partner (then opponent) repeats against every
 * other game in the schedule, and never the current one.
 */
export function repairMatch(rounds: Round[], matchId: string, lockedPairs: [PlayerId, PlayerId][] = []): Match | null {
  const target = rounds.flatMap((r) => r.matches).find((m) => m.id === matchId);
  if (!target) return null;
  const h = new History();
  for (const r of rounds) for (const m of r.matches) if (m.id !== matchId) h.addMatch(m);
  const [a, b] = target.teamA;
  const [c, d] = target.teamB;
  const locked = new Set(lockedPairs.map(([x, y]) => pairKey(x, y)));
  const splits: [PlayerId, PlayerId, PlayerId, PlayerId][] = [
    [a, b, c, d],
    [a, c, b, d],
    [a, d, b, c],
  ];
  const current = pairKey(a, b);
  let best: [PlayerId, PlayerId, PlayerId, PlayerId] | null = null;
  let bestCost = Infinity;
  for (const sp of splits) {
    if (pairKey(sp[0], sp[1]) === current || pairKey(sp[2], sp[3]) === current) continue; // must change
    // A locked pair in this game must stay one team.
    const teams = new Set([pairKey(sp[0], sp[1]), pairKey(sp[2], sp[3])]);
    const four = new Set([a, b, c, d]);
    if (lockedPairs.some(([x, y]) => four.has(x) && four.has(y) && !teams.has(pairKey(x, y)))) continue;
    const cost = matchCost(h, locked, ...sp);
    if (cost < bestCost) {
      bestCost = cost;
      best = sp;
    }
  }
  if (!best) return null;
  return { ...target, teamA: [best[0], best[1]], teamB: [best[2], best[3]], played: false, playing: false };
}

/**
 * Pair some unplayed games of one round again, leaving every other game as it is.
 * - "fresh": bring in people resting this round first (most owed a game first), and the
 *   game's own players only if there aren't enough resting.
 * - "any": draw from everyone in those games plus the resting, most owed first.
 * "Owed" counts only the rounds each person was there for, so late arrivals and the
 * people who were here early start level.
 * The players left out go to resting. Teams are split for the fewest repeats.
 */
export function rerollGames(
  rounds: Round[],
  roundIndex: number,
  matchIds: string[],
  eligible: Set<PlayerId>,
  mode: "fresh" | "any",
  rng: () => number,
  lockedPairs: [PlayerId, PlayerId][] = [],
): Round | null {
  const round = rounds[roundIndex];
  if (!round) return null;
  const targets = round.matches.filter((m) => matchIds.includes(m.id) && !m.played);
  if (targets.length === 0) return null;
  const targetIds = new Set(targets.map((m) => m.id));
  const inTargets = new Set(targets.flatMap((m) => [...m.teamA, ...m.teamB]));

  // History: every other game in the schedule.
  const h = new History();
  for (const r of rounds) for (const m of r.matches) if (!targetIds.has(m.id)) h.addMatch(m);

  // Who is owed a game, counted only over rounds each person was there for (the same
  // measure the planner uses). Early arrivals who played every game while few were
  // here are not behind or ahead: counting starts fresh for everyone who joins later.
  const owed = new Map<PlayerId, number>();
  for (const r of rounds) {
    if (r.index >= roundIndex) break;
    const playing = new Set(r.matches.flatMap((m) => [...m.teamA, ...m.teamB]));
    const present = [...playing, ...r.resting];
    if (present.length === 0) continue;
    const share = playing.size / present.length;
    for (const p of present) owed.set(p, (owed.get(p) ?? 0) + share - (playing.has(p) ? 1 : 0));
  }

  const resting = round.resting.filter((p) => eligible.has(p));
  const own = [...inTargets].filter((p) => eligible.has(p));
  const tiebreak = new Map([...resting, ...own].map((p) => [p, rng()]));
  const byGames = (list: PlayerId[]) =>
    list.slice().sort((a, b) => {
      const d = (owed.get(b) ?? 0) - (owed.get(a) ?? 0);
      return Math.abs(d) > 1e-9 ? d : tiebreak.get(a)! - tiebreak.get(b)!;
    });
  const order = mode === "fresh" ? [...byGames(resting), ...byGames(own)] : byGames([...resting, ...own]);

  // Take players in order, keeping locked pairs together.
  const partnerOf = new Map<PlayerId, PlayerId>();
  for (const [a, b] of lockedPairs) {
    partnerOf.set(a, b);
    partnerOf.set(b, a);
  }
  const pool = new Set(order);
  const slots = Math.min(targets.length, Math.floor(order.length / 4)) * 4;
  const chosen: PlayerId[] = [];
  const taken = new Set<PlayerId>();
  for (const p of order) {
    if (taken.has(p) || chosen.length >= slots) continue;
    const q = partnerOf.get(p);
    const unit = q && pool.has(q) && !taken.has(q) ? [p, q] : [p];
    if (chosen.length + unit.length > slots) continue;
    for (const x of unit) {
      chosen.push(x);
      taken.add(x);
    }
  }
  const k = Math.floor(chosen.length / 4);
  const groups = assignTeams(chosen.slice(0, k * 4), h, rng, 8, lockedPairs).matches;

  const remade: Match[] = groups.map((g, i) => ({
    ...targets[i],
    teamA: [g[0], g[1]],
    teamB: [g[2], g[3]],
    played: false,
    playing: false,
  }));
  // One game, same four people, same teams: at least change the split.
  if (remade.length === 1 && targets.length === 1) {
    const t = targets[0];
    const same = (m: Match) => new Set([pairKey(...m.teamA), pairKey(...m.teamB)]);
    const a = same(t);
    const b = same(remade[0]);
    if ([...a].every((x) => b.has(x))) {
      const split = repairMatch(rounds, t.id, lockedPairs);
      if (split) remade[0] = split;
    }
  }
  const playing = new Set(remade.flatMap((m) => [...m.teamA, ...m.teamB]));
  const dropped = new Set(targets.slice(remade.length).map((m) => m.id));
  const matches = round.matches
    .filter((m) => !dropped.has(m.id))
    .map((m) => remade.find((x) => x.id === m.id) ?? m);
  const restingNext = [...round.resting, ...inTargets].filter((p, i, all) => !playing.has(p) && all.indexOf(p) === i);
  return { ...round, matches, resting: restingNext };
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

function matchCost(
  h: History,
  locked: Set<string>,
  a0: PlayerId,
  a1: PlayerId,
  b0: PlayerId,
  b1: PlayerId,
): number {
  // A locked pair is meant to repeat, so it costs nothing.
  const pa = locked.has(pairKey(a0, a1)) ? 0 : h.partnerCount(a0, a1);
  const pb = locked.has(pairKey(b0, b1)) ? 0 : h.partnerCount(b0, b1);
  const o =
    h.opponentCount(a0, b0) ** 2 +
    h.opponentCount(a0, b1) ** 2 +
    h.opponentCount(a1, b0) ** 2 +
    h.opponentCount(a1, b1) ** 2;
  return PARTNER_WEIGHT * (pa * pa + pb * pb) + o;
}

/**
 * Split `players` (a multiple of 4) into games of 2 vs 2 with the lowest cost.
 * Locked pairs (both present) always end up on the same team.
 * Random starts + hill climbing: swap two free players, or swap two whole teams.
 */
export function assignTeams(
  players: PlayerId[],
  h: History,
  rng: () => number,
  restarts = 8,
  lockedPairs: [PlayerId, PlayerId][] = [],
): { matches: [PlayerId, PlayerId, PlayerId, PlayerId][]; cost: number } {
  const k = Math.floor(players.length / 4);
  if (k === 0) return { matches: [], cost: 0 };
  const group = players.slice(0, k * 4);
  const inGroup = new Set(group);
  const pairs = lockedPairs.filter(([a, b]) => inGroup.has(a) && inGroup.has(b));
  const locked = new Set(pairs.map(([a, b]) => pairKey(a, b)));
  const pinned = new Set(pairs.flat());
  const singles = group.filter((p) => !pinned.has(p));

  const cost = (pos: PlayerId[], m: number) => {
    const i = m * 4;
    return matchCost(h, locked, pos[i], pos[i + 1], pos[i + 2], pos[i + 3]);
  };

  let best: PlayerId[] = [];
  let bestCost = Infinity;

  for (let r = 0; r < restarts; r++) {
    // Teams of two: locked pairs as they are, then free players paired at random.
    const loose = shuffle(singles, rng);
    const teams: PlayerId[][] = [...pairs.map((p) => [...p])];
    for (let i = 0; i < loose.length; i += 2) teams.push([loose[i], loose[i + 1]]);
    const pos = shuffle(teams, rng).flat();
    const costs = Array.from({ length: k }, (_, m) => cost(pos, m));
    let total = costs.reduce((a, b) => a + b, 0);

    const tryMove = (swaps: [number, number][]): boolean => {
      const touched = [...new Set(swaps.flatMap(([i, j]) => [Math.floor(i / 4), Math.floor(j / 4)]))];
      const before = touched.reduce((acc, m) => acc + costs[m], 0);
      for (const [i, j] of swaps) [pos[i], pos[j]] = [pos[j], pos[i]];
      const after = touched.map((m) => cost(pos, m));
      const sum = after.reduce((x, y) => x + y, 0);
      if (sum < before) {
        touched.forEach((m, t) => (costs[m] = after[t]));
        total += sum - before;
        return true;
      }
      for (const [i, j] of swaps.slice().reverse()) [pos[i], pos[j]] = [pos[j], pos[i]];
      return false;
    };

    let improved = true;
    while (improved) {
      improved = false;
      const n = pos.length;
      // Visit moves in a random order so ties don't always resolve the same way.
      const order = shuffle(Array.from({ length: n }, (_, i) => i), rng);
      for (let x = 0; x < n; x++) {
        for (let y = x + 1; y < n; y++) {
          const i = order[x];
          const j = order[y];
          // Same team: nothing changes. Locked players only move with their team.
          if (Math.floor(i / 2) === Math.floor(j / 2)) continue;
          if (pinned.has(pos[i]) || pinned.has(pos[j])) continue;
          if (tryMove([[i, j]])) improved = true;
        }
      }
      const teamOrder = shuffle(Array.from({ length: n / 2 }, (_, t) => t), rng);
      for (let x = 0; x < teamOrder.length; x++) {
        for (let y = x + 1; y < teamOrder.length; y++) {
          const t1 = teamOrder[x];
          const t2 = teamOrder[y];
          if (Math.floor(t1 / 2) === Math.floor(t2 / 2)) continue; // same game: no change
          if (tryMove([[t1 * 2, t2 * 2], [t1 * 2 + 1, t2 * 2 + 1]])) improved = true;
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
  partnerOf: Map<PlayerId, PlayerId> = new Map(),
): { playing: PlayerId[]; resting: PlayerId[] } {
  // A locked pair is one unit: both play or both rest.
  const inPool = new Set(pool);
  const units: PlayerId[][] = [];
  for (const p of pool) {
    const q = partnerOf.get(p);
    if (q && inPool.has(q)) {
      if (p < q) units.push([p, q]);
    } else units.push([p]);
  }
  const owed = (u: PlayerId[]) => u.reduce((s, p) => s + (fair.deficit.get(p) ?? 0), 0) / u.length;
  const rested = (u: PlayerId[]) => u.some((p) => fair.restedLast.has(p));
  const tiebreak = new Map(units.map((u) => [u, rng()]));
  units.sort((a, b) => {
    const d = owed(b) - owed(a);
    if (Math.abs(d) > 1e-9) return d;
    const r = Number(rested(b)) - Number(rested(a));
    if (r !== 0) return r;
    return tiebreak.get(a)! - tiebreak.get(b)!;
  });

  const chosen: PlayerId[][] = [];
  const left: PlayerId[][] = [];
  let count = 0;
  for (const u of units) {
    if (count + u.length <= slots) {
      chosen.push(u);
      count += u.length;
    } else left.push(u);
  }
  // Games need groups of four: give back whole units until it fits.
  while (count % 4 !== 0 && chosen.length > 0) {
    const u = chosen.pop()!;
    count -= u.length;
    left.unshift(u);
  }
  return { playing: chosen.flat(), resting: left.flat() };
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

  const lockedPairs = input.lockedPairs ?? [];
  const partnerOf = new Map<PlayerId, PlayerId>();
  for (const [a, b] of lockedPairs) {
    partnerOf.set(a, b);
    partnerOf.set(b, a);
  }

  const makeGames = (players: PlayerId[], courtNumbers: number[]): Match[] => {
    const { matches: groups } = assignTeams(players, h, rng, players.length <= 8 ? 12 : 6, lockedPairs);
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

    const keepAll = old !== undefined && input.keepThrough !== undefined && ri <= input.keepThrough;
    if (old && (keepAll || (old.matches.length > 0 && fixed.length === old.matches.length))) {
      // Every game in this round is played or on court (or the caller asked to keep it): keep it as is.
      rounds.push(old);
      // Unplayed games kept on purpose still count, so later rounds avoid repeating them.
      for (const m of old.matches) if (!isLocked(m)) h.addMatch(m);
      const playing = new Set(old.matches.flatMap((m) => [...m.teamA, ...m.teamB]));
      updateFairness(fair, [...playing, ...old.resting], playing);
      carryOver(fixed);
      continue;
    }

    const busy = new Set(fixed.flatMap((m) => [...m.teamA, ...m.teamB]));
    const pool = input.participants
      .filter((p) => p.active && p.joinedRound <= ri && !busy.has(p.playerId))
      .map((p) => p.playerId);
    const usedCourts = new Set(fixed.map((m) => m.court));
    const available = input.courtsByRound?.[ri] ?? Array.from({ length: courts }, (_, i) => i + 1);
    const open = available.filter((c) => !usedCourts.has(c));
    const freeNow = open.filter((c) => !busyCourts.has(c));
    const freeLater = open.filter((c) => busyCourts.has(c));

    // Courts that are free now: nobody who is still on court.
    const ready = pool.filter((p) => !stillOnCourt.has(p));
    const first = pickPlayers(ready, Math.min(freeNow.length, Math.floor(ready.length / 4)) * 4, fair, rng, partnerOf);
    const freshNow = makeGames(first.playing, freeNow);

    // Courts still busy: anyone left, including the players finishing there.
    const rest = [...first.resting, ...pool.filter((p) => stillOnCourt.has(p))];
    const second = pickPlayers(rest, Math.min(freeLater.length, Math.floor(rest.length / 4)) * 4, fair, rng, partnerOf);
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
  const lockedKeys = new Set(lockedPairs.map(([a, b]) => pairKey(a, b)));
  const partnerRepeats = new Map([...h.partner].filter(([key]) => !lockedKeys.has(key)));
  return { rounds, score: [repeatScore(partnerRepeats), repeatScore(h.opponent), spread] };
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
