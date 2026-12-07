import type { Match, PlayerId, Round } from "./types";

export function pairKey(a: PlayerId, b: PlayerId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Who has partnered or faced whom, and how often.
 * Counts are numbers (not only integers) so games from earlier sessions can count for less.
 */
export class History {
  partner = new Map<string, number>();
  opponent = new Map<string, number>();
  games = new Map<PlayerId, number>();

  clone(): History {
    const h = new History();
    h.partner = new Map(this.partner);
    h.opponent = new Map(this.opponent);
    h.games = new Map(this.games);
    return h;
  }

  partnerCount(a: PlayerId, b: PlayerId): number {
    return this.partner.get(pairKey(a, b)) ?? 0;
  }

  opponentCount(a: PlayerId, b: PlayerId): number {
    return this.opponent.get(pairKey(a, b)) ?? 0;
  }

  gamesOf(p: PlayerId): number {
    return this.games.get(p) ?? 0;
  }

  addMatch(m: Pick<Match, "teamA" | "teamB">, weight = 1, countGames = true): void {
    const bump = (map: Map<string, number>, a: PlayerId, b: PlayerId) => {
      const k = pairKey(a, b);
      map.set(k, (map.get(k) ?? 0) + weight);
    };
    bump(this.partner, m.teamA[0], m.teamA[1]);
    bump(this.partner, m.teamB[0], m.teamB[1]);
    for (const a of m.teamA) for (const b of m.teamB) bump(this.opponent, a, b);
    if (countGames) {
      for (const p of [...m.teamA, ...m.teamB]) this.games.set(p, (this.games.get(p) ?? 0) + 1);
    }
  }
}

export function historyFromMatches(matches: Iterable<Pick<Match, "teamA" | "teamB">>): History {
  const h = new History();
  for (const m of matches) h.addMatch(m);
  return h;
}

/** Sum of squared counts: 0 when nobody repeats, grows fast as one pair repeats. */
export function repeatScore(map: Map<string, number>): number {
  let s = 0;
  for (const c of map.values()) s += c * c;
  return s;
}

/** Per-player numbers for the stats screens. `onlyPlayed` limits to games marked played. */
export function summarize(rounds: Round[], onlyPlayed = false): {
  history: History;
  rests: Map<PlayerId, number>;
} {
  const history = new History();
  const rests = new Map<PlayerId, number>();
  for (const r of rounds) {
    for (const m of r.matches) {
      if (onlyPlayed && !m.played) continue;
      history.addMatch(m);
    }
    if (!onlyPlayed || r.matches.every((m) => m.played)) {
      for (const p of r.resting) rests.set(p, (rests.get(p) ?? 0) + 1);
    }
  }
  return { history, rests };
}
