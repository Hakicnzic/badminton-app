"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { firstOpenRound, hasCourtConflict, isLocked, planSchedule } from "@/lib/scheduler";
import { randomId, randomSeed } from "@/lib/random";
import type { Expense, Match, Player, PlayerId, Session } from "@/lib/types";
import { arrivalHourNow, leaveHourNow } from "@/lib/billing";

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

  createSession: (input: NewSessionInput) => string;
  deleteSession: (id: string) => void;
  updateSettings: (id: string, patch: SettingsPatch) => void;

  setMatchPlayed: (sessionId: string, matchId: string, played: boolean) => void;
  /**
   * A game is on court now: keep it, and if a free court's next game needs one of
   * its players, pair the not-yet-started games again around them.
   */
  setMatchPlaying: (sessionId: string, matchId: string) => void;
  /** A game left over in a partly played round will not be played: pair that court again. */
  cancelMatch: (sessionId: string, matchId: string) => void;
  /** Marks every game in rounds 0..roundIndex as played, and the rest as not played. */
  setPlayedThrough: (sessionId: string, roundIndex: number) => void;

  /** Checks a roster player into a session (adds them if they are not in it yet). */
  checkIn: (sessionId: string, playerId: PlayerId) => void;
  checkOut: (sessionId: string, playerId: PlayerId) => void;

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

function plan(session: Session, sessions: Session[], avoid: Pick<Match, "teamA" | "teamB">[] = []): Session {
  const checkedIn = session.participants.filter((p) => p.active).length;
  const anyPlayed = session.rounds.some((r) => r.matches.some(isLocked));
  // Nothing to schedule until at least one game's worth of people have checked in.
  if (checkedIn < 4 && !anyPlayed) return { ...session, rounds: [], needsReplan: false };
  const rounds = planSchedule({
    totalRounds: session.totalRounds,
    courts: session.courts,
    participants: session.participants,
    existingRounds: session.rounds,
    lockedPairs: session.lockedPairs ?? [],
    priorMatches: [...priorMatchesFor(sessions, session), ...avoid],
    seed: randomSeed(),
  });
  return { ...session, rounds, needsReplan: false };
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

        setMatchPlayed: (sessionId, matchId, played) =>
          updateSession(sessionId, (s) => ({
            ...s,
            rounds: s.rounds.map((r) => ({
              ...r,
              matches: r.matches.map((m) => (m.id === matchId ? { ...m, played, playing: false } : m)),
            })),
          })),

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

        cancelMatch: (sessionId, matchId) => {
          const sessions = get().sessions;
          // An unplayed, not-on-court game is not kept by the planner, so replanning pairs that court afresh.
          updateSession(sessionId, (s) => {
            const cancelled = s.rounds.flatMap((r) => r.matches).find((m) => m.id === matchId);
            const next = {
              ...s,
              rounds: s.rounds.map((r) => ({
                ...r,
                matches: r.matches.map((m) => (m.id === matchId ? { ...m, played: false, playing: false } : m)),
              })),
            };
            // Nudge away from making the very same game again.
            return plan(next, sessions, cancelled ? [cancelled] : []);
          });
        },

        setPlayedThrough: (sessionId, roundIndex) =>
          updateSession(sessionId, (s) => ({
            ...s,
            rounds: s.rounds.map((r) => ({
              ...r,
              matches: r.matches.map((m) =>
                r.index <= roundIndex ? { ...m, played: true, playing: false } : { ...m, played: false },
              ),
            })),
          })),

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

        setTimes: (sessionId, playerId, times) =>
          updateSession(sessionId, (s) => ({
            ...s,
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
