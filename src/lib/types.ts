export type PlayerId = string;

/** A friend in the shared roster. Reused across sessions. */
export interface Player {
  id: PlayerId;
  name: string;
  /** Hidden from the roster picker, but kept so old sessions still show the name. */
  archived?: boolean;
}

/** A player taking part in one session. */
export interface Participant {
  playerId: PlayerId;
  /** Checked in and available for games that have not been played yet. */
  active: boolean;
  /** First round index (0-based) this player can be scheduled in. */
  joinedRound: number;
  /** Arrival time, HH:mm. Missing means from the start. */
  arrivedAt?: string;
  /** Time they left, HH:mm. Missing means they stayed to the end. */
  leftAt?: string;
  /** Still here (and paying) but taking a break: not put into new games. */
  sittingOut?: boolean;
}

/** One court booked for a stretch of time. The same court number can appear twice (e.g. extended later). */
export interface CourtBooking {
  id: string;
  court: number;
  /** HH:mm */
  start: string;
  /** HH:mm; at or before start means after midnight. */
  end: string;
}

/** Money someone paid for the session: court booking, or shuttles. */
export type Expense =
  | { id: string; kind: "court"; payerId?: PlayerId; amount: number; note?: string }
  | {
      id: string;
      kind: "shuttle";
      payerId?: PlayerId;
      quantity: number;
      /** Price is per shuttle or per tube (12 shuttles). */
      unit: "shuttle" | "tube";
      unitPrice: number;
      note?: string;
    };

/** A doubles game: two players per side. */
export interface Match {
  id: string;
  /** Court number, starting at 1. */
  court: number;
  teamA: [PlayerId, PlayerId];
  teamB: [PlayerId, PlayerId];
  /** Marked as already played. Played games are never rescheduled. */
  played: boolean;
  /**
   * On court right now. Kept like a played game (and counted as history),
   * and its players are left out of the next round so free courts can start without waiting.
   */
  playing?: boolean;
}

export interface Round {
  /** 0-based. Shown to people as index + 1. */
  index: number;
  matches: Match[];
  resting: PlayerId[];
}

export interface Session {
  id: string;
  name: string;
  /** ISO date-time the session was created. */
  createdAt: string;
  courts: number;
  /** Start time, HH:mm. The session runs for durationMinutes from here. */
  startTime?: string;
  minutesPerGame: number;
  durationMinutes: number;
  totalRounds: number;
  participants: Participant[];
  rounds: Round[];
  /** Also count games played in earlier sessions when avoiding repeats. */
  useGlobalHistory: boolean;
  expenses?: Expense[];
  /** Court bookings; the session runs from the first start to the last end. */
  bookings?: CourtBooking[];
  /** Fixed partners: each pair always plays on the same team. */
  lockedPairs?: [PlayerId, PlayerId][];
  /** Players or courts changed since the schedule was last made. */
  needsReplan?: boolean;
}
