import { formatTime, parseTime } from "./time";
import { roundsFor } from "./scheduler";
import type { CourtBooking, Session } from "./types";

/** A booking on the session's timeline (minutes; may run past midnight). */
export interface BookingSpan {
  court: number;
  start: number;
  end: number;
}

/** The session's court bookings; older sessions get one booking per court over the whole time. */
export function sessionBookings(session: Session): CourtBooking[] {
  if (session.bookings && session.bookings.length > 0) return session.bookings;
  const start = parseTime(session.startTime ?? "18:00");
  return Array.from({ length: Math.max(0, session.courts) }, (_, i) => ({
    id: `court-${i + 1}`,
    court: i + 1,
    start: formatTime(start),
    end: formatTime(start + session.durationMinutes),
  }));
}

/** Bookings as minute spans on one timeline: an end at or before the start is the next day. */
export function spans(bookings: CourtBooking[]): BookingSpan[] {
  if (bookings.length === 0) return [];
  const first = Math.min(...bookings.map((b) => parseTime(b.start)));
  // Starts much earlier than the earliest evening booking are after midnight.
  const day = (t: number) => (t < first - 6 * 60 ? t + 1440 : t);
  return bookings.map((b) => {
    const start = day(parseTime(b.start));
    let end = parseTime(b.end);
    while (end <= start) end += 1440;
    return { court: b.court, start, end };
  });
}

/** From the first booking's start to the last booking's end. */
export function bookingWindow(bookings: CourtBooking[]): { start: number; end: number } {
  const s = spans(bookings);
  if (s.length === 0) return { start: parseTime("18:00"), end: parseTime("18:00") };
  return { start: Math.min(...s.map((b) => b.start)), end: Math.max(...s.map((b) => b.end)) };
}

/** Courts booked for the whole of [from, to). */
export function courtsAt(bookings: CourtBooking[], from: number, to: number): number[] {
  const set = new Set(
    spans(bookings)
      .filter((b) => b.start <= from && b.end >= to)
      .map((b) => b.court),
  );
  return [...set].sort((a, b) => a - b);
}

/** Court-minutes booked inside [from, to): what the court bill for that stretch covers. */
export function bookedMinutes(bookings: CourtBooking[], from: number, to: number): number {
  return spans(bookings).reduce((sum, b) => sum + Math.max(0, Math.min(b.end, to) - Math.max(b.start, from)), 0);
}

/** Most courts booked at the same time. */
export function maxCourts(bookings: CourtBooking[]): number {
  const s = spans(bookings);
  let best = 0;
  for (const b of s) best = Math.max(best, courtsAt(bookings, b.start, b.start + 1).length);
  return best;
}

/** Which courts each round can use, from the round's place in time. */
export function courtsByRound(session: Session, rounds: number): number[][] {
  const bookings = sessionBookings(session);
  const { start, end } = bookingWindow(bookings);
  const mpg = session.minutesPerGame;
  // Extra rounds (games ran faster than planned) use the courts booked at the end.
  const last = courtsAt(bookings, Math.max(start, end - mpg), end);
  return Array.from({ length: rounds }, (_, r) => {
    const from = start + r * mpg;
    return from + mpg > end ? last : courtsAt(bookings, from, from + mpg);
  });
}

/** Session fields that follow from its bookings. Keeps every round that has a played or on-court game. */
export function fromBookings(
  session: Pick<Session, "minutesPerGame" | "rounds"> & { totalRounds?: number },
  bookings: CourtBooking[],
): Pick<Session, "bookings" | "startTime" | "durationMinutes" | "courts" | "totalRounds"> {
  const { start, end } = bookingWindow(bookings);
  let lastLocked = -1;
  session.rounds.forEach((r, i) => {
    if (r.matches.some((m) => m.played || m.playing)) lastLocked = i;
  });
  return {
    bookings,
    startTime: formatTime(start),
    durationMinutes: end - start,
    courts: maxCourts(bookings),
    // Keep the session's round count (rounds are added as people arrive); new sessions without one fill the time.
    totalRounds: Math.max(session.totalRounds ?? roundsFor(end - start, session.minutesPerGame), lastLocked + 1),
  };
}
