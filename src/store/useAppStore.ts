"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { firstOpenRound, hasCourtConflict, isLocked, planSchedule, rerollGames } from "@/lib/scheduler";
import { createRng, randomId, randomSeed } from "@/lib/random";
import { courtsByRound, fromBookings, sessionBookings, spans } from "@/lib/courts";
import type { CourtBooking, Expense, Match, Participant, Player, PlayerId, Session } from "@/lib/types";
import { arrivalHourNow, computeBill, leaveHourNow, sessionTimes } from "@/lib/billing";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export interface NewSessionInput {
  name: string;
  courts: number;
  minutesPerGame: number;
  durationMinutes: number;
  totalRounds: number;
  playerIds: PlayerId[];
  useGlobalHistory: boolean;
  /** HH:mm */
  startTime?: string;
  /** Court bookings; when given they set courts, start, duration and rounds. */
  bookings?: CourtBooking[];
}

export interface SettingsPatch {
  name?: string;
  courts?: number;
  minutesPerGame?: number;
  durationMinutes?: number;
  totalRounds?: number;
  useGlobalHistory?: boolean;
  startTime?: string;
}

interface AppState {
  players: Player[];
  sessions: Session[];

  /** Adds a friend to the roster, or returns the existing one with that name. */
  addPlayer: (name: string) => PlayerId | null;
  renamePlayer: (id: PlayerId, name: string) => void;
  archivePlayer: (id: PlayerId, archived: boolean) => void;
  /** Remove several friends from the roster at once (kept for old sessions' history). */
  archivePlayers: (ids: PlayerId[]) => void;

  createSession: (input: NewSessionInput) => string;
  deleteSession: (id: string) => void;
  updateSettings: (id: string, patch: SettingsPatch) => void;

  setMatchPlayed: (sessionId: string, matchId: string, played: boolean) => void;
  /**
   * A game is on court now: keep it, and if a free court's next game needs one of
   * its players, pair the not-yet-started games again around them.
   */
  setMatchPlaying: (sessionId: string, matchId: string) => void;
  /** New people for one game (resting players first); nothing else changes. */
  cancelMatch: (sessionId: string, matchId: string) => void;
  /** Draw every unplayed game of a round again (played games in it stay), then re-pair the later rounds around it. */
  rerollRound: (sessionId: string, roundIndex: number) => void;
  /** Pair one more round after the last one. */
  addRound: (sessionId: string) => void;
  /** Marks every game in rounds 0..roundIndex as played, and the rest as not played. */
  setPlayedThrough: (sessionId: string, roundIndex: number) => void;

  /** Checks a roster player into a session (adds them if they are not in it yet). */
  checkIn: (sessionId: string, playerId: PlayerId) => void;
  checkOut: (sessionId: string, playerId: PlayerId) => void;

  /** Take a break (still here and paying) or come back to play. Replan to apply. */
  setSittingOut: (sessionId: string, playerId: PlayerId, sittingOut: boolean) => void;
  /**
   * In one round, put `replacement` where `playerId` is in a game not yet played. If the replacement
   * is in another game of that round the two swap; otherwise `playerId` goes to resting.
   */
  swapPlayer: (sessionId: string, roundIndex: number, playerId: PlayerId, replacement: PlayerId) => void;
  /** Replace the court bookings (e.g. add a court booked later). Updates times and rounds; replan to apply. */
  setBookings: (sessionId: string, bookings: CourtBooking[]) => void;
  /** Edit arrival / leaving times (HH:mm; empty string clears). */
  setTimes: (sessionId: string, playerId: PlayerId, times: { arrivedAt?: string; leftAt?: string }) => void;
  addExpense: (sessionId: string, expense: DistributiveOmit<Expense, "id">) => void;
  updateExpense: (sessionId: string, expense: Expense) => void;
  removeExpense: (sessionId: string, id: string) => void;

  /** Two players always partner from now on (games already played or on court stay as they are). */
  lockPair: (sessionId: string, a: PlayerId, b: PlayerId) => void;
  unlockPair: (sessionId: string, a: PlayerId, b: PlayerId) => void;

  /** Remakes every game not marked played. */
  replan: (sessionId: string) => void;

  importData: (data: { players: Player[]; sessions: Session[] }) => void;
}

function priorMatchesFor(sessions: Session[], current: Session): Pick<Match, "teamA" | "teamB">[] {
  if (!current.useGlobalHistory) return [];
  return sessions
    .filter((s) => s.id !== current.id)
    .flatMap((s) => s.rounds.flatMap((r) => r.matches.filter((m) => m.played)));
}

/**
 * Who the planner may put into games: checked in, not on a break, and only from
 * the round that matches their arrival hour.
 */
/** Who can be put into a game right now: checked in and not on a break. */
function eligibleNow(session: Session): Set<PlayerId> {
  return new Set(session.participants.filter((p) => p.active && !p.sittingOut).map((p) => p.playerId));
}

function schedulable(session: Session): Participant[] {
  const bill = computeBill(session);
  const from = new Map(bill.people.map((p) => [p.playerId, p.from]));
  return session.participants.map((p) => {
    const arrivedRound = Math.max(0, Math.ceil(((from.get(p.playerId) ?? bill.start) - bill.start) / session.minutesPerGame));
    return {
      ...p,
      active: p.active && !p.sittingOut,
      joinedRound: Math.max(p.joinedRound, arrivedRound),
    };
  });
}

function plan(
  session: Session,
  sessions: Session[],
  avoid: Pick<Match, "teamA" | "teamB">[] = [],
  keepThrough?: number,
): Session {
  const checkedIn = session.participants.filter((p) => p.active && !p.sittingOut).length;
  const anyPlayed = session.rounds.some((r) => r.matches.some(isLocked));
  // Nothing to schedule until at least one game's worth of people have checked in.
  if (checkedIn < 4 && !anyPlayed) return { ...session, rounds: [], needsReplan: false };
  const rounds = planSchedule({
    totalRounds: session.totalRounds,
    courts: session.courts,
    participants: schedulable(session),
    existingRounds: session.rounds,
    courtsByRound: courtsByRound(session, Math.max(session.totalRounds, session.rounds.length)),
    lockedPairs: session.lockedPairs ?? [],
    keepThrough,
    priorMatches: [...priorMatchesFor(sessions, session), ...avoid],
    seed: randomSeed(),
  });
  return { ...session, rounds, needsReplan: false };
}

/**
 * Every round is played but there is still time on the clock: pair one more round
 * straight away, using everything played so far.
 */
function extendIfAllPlayed(session: Session, sessions: Session[], now = new Date()): Session {
  const allPlayed =
    session.rounds.length > 0 && session.rounds.every((r) => r.matches.length > 0 && r.matches.every((m) => m.played));
  if (!allPlayed || sessionOver(session, now)) return session;
  return plan({ ...session, totalRounds: session.rounds.length + 1 }, sessions);
}

/** The device clock is past the session's end time (a time before the start counts as not over). */
export function sessionOver(session: Session, now = new Date()): boolean {
  const { start, end } = sessionTimes(session);
  let t = now.getHours() * 60 + now.getMinutes();
  if (t < start - 6 * 60) t += 1440;
  return t >= end;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const updateSession = (id: string, fn: (s: Session) => Session) =>
        set((state) => ({ sessions: state.sessions.map((s) => (s.id === id ? fn(s) : s)) }));

      return {
        players: [],
        sessions: [],

        addPlayer: (rawName) => {
          const name = rawName.trim();
          if (!name) return null;
          const existing = get().players.find((p) => p.name.toLowerCase() === name.toLowerCase());
          if (existing) {
            if (existing.archived) get().archivePlayer(existing.id, false);
            return existing.id;
          }
          const id = randomId();
          set((state) => ({ players: [...state.players, { id, name }] }));
          return id;
        },

        renamePlayer: (id, rawName) => {
          const name = rawName.trim();
          if (!name) return;
          set((state) => ({ players: state.players.map((p) => (p.id === id ? { ...p, name } : p)) }));
        },

        archivePlayer: (id, archived) =>
          set((state) => ({ players: state.players.map((p) => (p.id === id ? { ...p, archived } : p)) })),

        archivePlayers: (ids) => {
          const gone = new Set(ids);
          set((state) => ({ players: state.players.map((p) => (gone.has(p.id) ? { ...p, archived: true } : p)) }));
        },

        createSession: (input) => {
          const id = randomId();
          const draft: Session = {
            id,
            name: input.name.trim() || "ก๊วนแบด",
            createdAt: new Date().toISOString(),
            courts: input.courts,
            minutesPerGame: input.minutesPerGame,
            durationMinutes: input.durationMinutes,
            startTime: input.startTime ?? "18:00",
            totalRounds: input.totalRounds,
            participants: input.playerIds.map((playerId) => ({ playerId, active: true, joinedRound: 0 })),
            rounds: [],
            useGlobalHistory: input.useGlobalHistory,
          };
          if (input.bookings && input.bookings.length > 0) {
            const derived = fromBookings(draft, input.bookings);
            Object.assign(draft, derived, { totalRounds: input.totalRounds || derived.totalRounds });
          }
          const session = plan(draft, get().sessions);
          set((state) => ({ sessions: [session, ...state.sessions] }));
          return id;
        },

        deleteSession: (id) => set((state) => ({ sessions: state.sessions.filter((s) => s.id !== id) })),

        updateSettings: (id, patch) =>
          updateSession(id, (s) => {
            const next = { ...s, ...patch };
            const changesSchedule =
              (patch.courts !== undefined && patch.courts !== s.courts) ||
              (patch.totalRounds !== undefined && patch.totalRounds !== s.totalRounds) ||
              (patch.useGlobalHistory !== undefined && patch.useGlobalHistory !== s.useGlobalHistory);
            return changesSchedule ? { ...next, needsReplan: true } : next;
          }),

        setMatchPlayed: (sessionId, matchId, played) => {
          const sessions = get().sessions;
          updateSession(sessionId, (s) => {
            const rounds = s.rounds.map((r) => {
              if (!r.matches.some((m) => m.id === matchId)) return r;
              return {
                ...r,
                matches: r.matches.map((m) =>
                  m.id === matchId
                    ? { ...m, played, playing: false }
                    : // A court finished first: the others in this round are taken to be still playing.
                      played && !m.played
                      ? { ...m, playing: true }
                      : m,
                ),
              };
            });
            const next = { ...s, rounds };
            // So the free court can start now, re-pair upcoming games that need someone still on court.
            const fixed = played && hasCourtConflict(rounds) ? plan(next, sessions) : next;
            return extendIfAllPlayed(fixed, sessions);
          });
        },

        addRound: (sessionId) => {
          const sessions = get().sessions;
          updateSession(sessionId, (s) => plan({ ...s, totalRounds: Math.max(s.totalRounds, s.rounds.length) + 1 }, sessions));
        },

        setMatchPlaying: (sessionId, matchId) => {
          const sessions = get().sessions;
          updateSession(sessionId, (s) => {
            const next = {
              ...s,
              rounds: s.rounds.map((r) => ({
                ...r,
                matches: r.matches.map((m) => (m.id === matchId ? { ...m, played: false, playing: true } : m)),
              })),
            };
            // Only reshuffle when we must, so games people are walking onto stay put.
            return hasCourtConflict(next.rounds) ? plan(next, sessions) : next;
          });
        },

        cancelMatch: (sessionId, matchId) =>
          // New people for just this court (resting players first); other courts stay.
          updateSession(sessionId, (s) => {
            const ri = s.rounds.findIndex((r) => r.matches.some((m) => m.id === matchId));
            const next = rerollGames(s.rounds, ri, [matchId], eligibleNow(s), "fresh", createRng(randomSeed()), s.lockedPairs ?? []);
            return next ? { ...s, rounds: s.rounds.map((r, i) => (i === ri ? next : r)) } : s;
          }),

        rerollRound: (sessionId, roundIndex) =>
          // Every game in the round that isn't played yet, drawn again; played ones stay.
          updateSession(sessionId, (s) => {
            const r = s.rounds[roundIndex];
            if (!r) return s;
            const ids = r.matches.filter((m) => !m.played).map((m) => m.id);
            const next = rerollGames(s.rounds, roundIndex, ids, eligibleNow(s), "any", createRng(randomSeed()), s.lockedPairs ?? []);
            if (!next) return s;
            // Later rounds are re-paired around the new one: who has played more or less, and who met whom.
            const updated = { ...s, rounds: s.rounds.map((x, i) => (i === roundIndex ? next : x)) };
            return plan(updated, get().sessions, [], roundIndex);
          }),

        setPlayedThrough: (sessionId, roundIndex) => {
          const sessions = get().sessions;
          updateSession(sessionId, (s) =>
            extendIfAllPlayed(
              {
                ...s,
                rounds: s.rounds.map((r) => ({
                  ...r,
                  matches: r.matches.map((m) =>
                    r.index <= roundIndex ? { ...m, played: true, playing: false } : { ...m, played: false },
                  ),
                })),
              },
              sessions,
            ),
          );
        },

        checkIn: (sessionId, playerId) =>
          updateSession(sessionId, (s) => {
            // A late arrival can play from the first game not yet played.
            const joinedRound = s.participants.length && s.rounds.length ? firstOpenRound(s.rounds) : 0;
            const existing = s.participants.find((p) => p.playerId === playerId);
            // Arrival time is recorded at the first check-in; coming back clears the leaving time.
            const participants = existing
              ? s.participants.map((p) =>
                  p.playerId === playerId
                    ? { ...p, active: true, joinedRound, arrivedAt: p.arrivedAt ?? arrivalHourNow(s), leftAt: undefined }
                    : p,
                )
              : [...s.participants, { playerId, active: true, joinedRound, arrivedAt: arrivalHourNow(s) }];
            return { ...s, participants, needsReplan: true };
          }),

        checkOut: (sessionId, playerId) =>
          updateSession(sessionId, (s) => ({
            ...s,
            participants: s.participants.map((p) =>
              p.playerId === playerId ? { ...p, active: false, leftAt: leaveHourNow(s) } : p,
            ),
            needsReplan: true,
          })),

        setSittingOut: (sessionId, playerId, sittingOut) =>
          updateSession(sessionId, (s) => ({
            ...s,
            participants: s.participants.map((p) => (p.playerId === playerId ? { ...p, sittingOut } : p)),
            needsReplan: s.rounds.length > 0,
          })),

        swapPlayer: (sessionId, roundIndex, playerId, replacement) =>
          updateSession(sessionId, (s) => ({
            ...s,
            rounds: s.rounds.map((r) => {
              if (r.index !== roundIndex || playerId === replacement) return r;
              const sub = (id: PlayerId) => (id === playerId ? replacement : id === replacement ? playerId : id);
              const inGame = (m: Match) => [...m.teamA, ...m.teamB].includes(playerId);
              const target = r.matches.find(inGame);
              if (!target || target.played) return r;
              const other = r.matches.find((m) => m !== target && [...m.teamA, ...m.teamB].includes(replacement));
              if (other?.played) return r; // never rewrite a finished game
              const matches = r.matches.map((m) =>
                m === target || m === other
                  ? { ...m, teamA: m.teamA.map(sub) as [PlayerId, PlayerId], teamB: m.teamB.map(sub) as [PlayerId, PlayerId] }
                  : m,
              );
              const resting = other
                ? r.resting
                : [...r.resting.filter((id) => id !== replacement), playerId];
              return { ...r, matches, resting };
            }),
          })),

        setBookings: (sessionId, bookings) =>
          updateSession(sessionId, (s) => {
            if (bookings.length === 0) return s;
            // A court renumbered (same booking, new number) keeps its games: relabel them.
            const before = sessionBookings(s);
            const renamed = new Map<number, number>();
            for (const b of bookings) {
              const old = before.find((o) => o.id === b.id);
              if (old && old.court !== b.court && !bookings.some((x) => x.id !== b.id && x.court === old.court)) {
                renamed.set(old.court, b.court);
              }
            }
            const rounds =
              renamed.size === 0
                ? s.rounds
                : s.rounds.map((r) => ({
                    ...r,
                    matches: r.matches
                      .map((m) => (renamed.has(m.court) ? { ...m, court: renamed.get(m.court)! } : m))
                      .sort((a, b) => a.court - b.court),
                  }));
            const timesChanged = JSON.stringify(spans(before).map((x) => [x.start, x.end])) !==
              JSON.stringify(spans(bookings).map((x) => [x.start, x.end])) || before.length !== bookings.length;
            return {
              ...s,
              rounds,
              ...fromBookings({ ...s, rounds }, bookings),
              needsReplan: s.needsReplan || (s.rounds.length > 0 && (timesChanged || renamed.size === 0)),
            };
          }),

        setTimes: (sessionId, playerId, times) =>
          updateSession(sessionId, (s) => ({
            ...s,
            // A new arrival hour changes which rounds they can play in.
            needsReplan: s.needsReplan || (times.arrivedAt !== undefined && s.rounds.length > 0),
            participants: s.participants.map((p) => {
              if (p.playerId !== playerId) return p;
              const next = { ...p };
              if (times.arrivedAt !== undefined) next.arrivedAt = times.arrivedAt || undefined;
              if (times.leftAt !== undefined) next.leftAt = times.leftAt || undefined;
              return next;
            }),
          })),

        addExpense: (sessionId, expense) =>
          updateSession(sessionId, (s) => ({
            ...s,
            expenses: [...(s.expenses ?? []), { ...expense, id: randomId() } as Expense],
          })),

        updateExpense: (sessionId, expense) =>
          updateSession(sessionId, (s) => ({
            ...s,
            expenses: (s.expenses ?? []).map((e) => (e.id === expense.id ? expense : e)),
          })),

        removeExpense: (sessionId, id) =>
          updateSession(sessionId, (s) => ({ ...s, expenses: (s.expenses ?? []).filter((e) => e.id !== id) })),

        lockPair: (sessionId, a, b) =>
          updateSession(sessionId, (s) => {
            const pairs = s.lockedPairs ?? [];
            if (a === b || pairs.some((p) => p.includes(a) || p.includes(b))) return s;
            return { ...s, lockedPairs: [...pairs, [a, b]], needsReplan: s.rounds.length > 0 };
          }),

        unlockPair: (sessionId, a, b) =>
          updateSession(sessionId, (s) => ({
            ...s,
            lockedPairs: (s.lockedPairs ?? []).filter((p) => !(p.includes(a) && p.includes(b))),
            needsReplan: s.rounds.length > 0,
          })),

        replan: (sessionId) => {
          const sessions = get().sessions;
          updateSession(sessionId, (s) => plan(s, sessions));
        },

        importData: (data) => {
          if (!Array.isArray(data?.players) || !Array.isArray(data?.sessions)) {
            throw new Error("ไฟล์ไม่ถูกต้อง");
          }
          set({ players: data.players, sessions: data.sessions });
        },
      };
    },
    {
      name: "badminton-matchmaker",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ players: state.players, sessions: state.sessions }),
      // Rehydrated by <StoreHydration /> on the client to avoid server/client mismatches.
      skipHydration: true,
    },
  ),
);

export function useSession(id: string): Session | undefined {
  return useAppStore((s) => s.sessions.find((x) => x.id === id));
}

export function usePlayerNames(): (id: PlayerId) => string {
  const players = useAppStore((s) => s.players);
  const map = new Map(players.map((p) => [p.id, p.name]));
  return (id) => map.get(id) ?? "?";
}
