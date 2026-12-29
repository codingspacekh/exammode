/**
 * An open run and the network that carries it (architecture §2.7): what the classroom server may ask of a run, and
 * what the teacher's desk asks of the network.
 */
import type { FromStudent, FromTeacher, Inventory, Stopped, Upload } from '@contracts/network/messages';
import type { Received } from './teacher-files';

/** A student's connection, as the classroom sees it. */
export interface Link {
  send(msg: FromTeacher): void;
  close(): void;
  /** the computer's address, for counting wrong codes */
  readonly from?: string;
}

export type Receipt = Extract<FromTeacher, { type: 'receipt' }>;
export type UploadResult = { ok: true; receipt?: Receipt } | { ok: false; why: 'unknown' | 'refused' | 'mismatch' | 'tooMuch' };

/** A run, as the server hands it what arrives. Every decision is the run's. */
export interface Room {
  readonly id: string;
  /** what is announced; nothing once it has ended */
  listing(): { runId: string; title: string; teacher: string; class: string; minutes: number } | undefined;
  names(): { id: string; name: string; email?: string }[];
  receive(link: Link, msg: FromStudent): Promise<void>;
  dropped(link: Link): void;
  /** false: no attempt has this token */
  stopped(msg: Stopped): Promise<boolean>;
  knows(token: string): boolean;
  /** the computer this attempt is on; nothing: no student is in with this token */
  pcOf(token: string): string | undefined;
  givenFile(token: string, name: string): string | undefined;
  mayUpload(meta: Upload): 'ok' | 'unknown' | 'refused';
  /** an upload has begun: the student's ExamMode is there */
  heard(token: string): Promise<void>;
  upload(meta: Upload, received: Received[]): Promise<UploadResult>;
  /** the laptop couldn't keep the files */
  uploadFailed(token: string, error: unknown): Promise<void>;
  tick(): Promise<void>;
}

/** The classroom network, as the desk opens and closes it. */
export interface ClassroomNetwork {
  readonly port: number;
  open(): Promise<void>;
  close(): Promise<void>;
  add(room: Room): void;
  remove(runId: string): void;
  /** announces the open runs now, not at the next turn */
  announce(): void;
  /** who keeps what a lab computer says it has installed; false: it wasn't kept */
  onInventory(keep: (report: Inventory) => Promise<boolean>): void;
}
