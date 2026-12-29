/**
 * Who sits where in a run: each student's attempt with what the classroom adds to it — the token that proves which
 * attempt a message is about, the connection it comes over, and a refused join that waits for the teacher.
 */
import type { Attempt } from '@domain/session/attempt';
import type { Link } from '../ports/classroom';
import { randomWord } from '../random';

export interface Seat {
  attempt: Attempt;
  /** the attempt's row, once it has one */
  id?: number;
  token?: string;
  receipt?: string;
  link?: Link;
  /** a refused join, still connected, waiting for the teacher */
  waiting?: Link;
  /** how many files the teacher's laptop has from this student */
  files?: number;
  /** told that the time is up, or that the exam was ended */
  toldEnd?: boolean;
  /** a beat has come over `link`: the ExamMode at the other end is alive */
  beating?: boolean;
  /** when the teacher was last told this student's files couldn't be kept */
  failedAt?: number;
}

export class Seats {
  private readonly seats = new Map<string, Seat>();
  private readonly tokens = new Map<string, string>();
  private readonly links = new Map<Link, string>();

  /** A student's seat as the store has it; one who hasn't joined has an empty one. */
  set(studentId: string, seat: Seat = { attempt: { state: 'notJoined', extraMinutes: 0, warnings: 0 } }): void {
    this.seats.set(studentId, seat);
    if (seat.token) this.tokens.set(seat.token, studentId);
  }

  find(studentId: string | undefined): Seat | undefined {
    return studentId === undefined ? undefined : this.seats.get(studentId);
  }

  of(studentId: string): Seat {
    const seat = this.seats.get(studentId);
    if (!seat) throw new Error(`No student ${studentId} in this run's class`);
    return seat;
  }

  all(): IterableIterator<[string, Seat]> {
    return this.seats.entries();
  }

  /** Whose attempt has this token? */
  byToken(token: string): string | undefined {
    return this.tokens.get(token);
  }

  /** Who is at the other end of this connection? */
  byLink(link: Link): string | undefined {
    return this.links.get(link);
  }

  /** A new token: the one before proves nothing any more. */
  giveToken(studentId: string): void {
    const seat = this.of(studentId);
    this.takeToken(seat);
    seat.token = randomWord(24);
    seat.toldEnd = false;
    this.tokens.set(seat.token, studentId);
  }

  takeToken(seat: Seat): void {
    if (seat.token) this.tokens.delete(seat.token);
    seat.token = undefined;
  }

  /** This connection is the student's now; an older one is closed. */
  connect(studentId: string, link: Link): void {
    const seat = this.of(studentId);
    if (seat.link !== link) this.hangUp(seat);
    seat.link = link;
    seat.beating = false;
    this.links.set(link, studentId);
  }

  /** The student's connection is closed from here. */
  hangUp(seat: Seat): void {
    const { link } = seat;
    if (!link) return;
    this.links.delete(link);
    seat.link = undefined;
    link.close();
  }

  /** A connection closed at the other end. Answers whose it was. */
  dropped(link: Link): string | undefined {
    const studentId = this.links.get(link);
    if (studentId !== undefined) {
      this.links.delete(link);
      this.of(studentId).link = undefined;
    }
    for (const seat of this.seats.values()) if (seat.waiting === link) seat.waiting = undefined;
    return studentId;
  }
}
