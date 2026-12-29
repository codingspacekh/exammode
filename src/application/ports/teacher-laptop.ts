/**
 * The teacher's laptop, as a lab computer reaches it (architecture §2.7): the open connection, the requests, and
 * the exams that are heard on the network. Real sockets in src/infrastructure/network.
 */
import type { HttpError } from '@contracts/network/http';
import type { Beacon, FileMeta, Inventory, Upload } from '@contracts/network/messages';
import type { Trust } from '@domain/trust/licence';

/** The open connection to the teacher's laptop (the protocol's WebSocket). */
export interface Connection {
  readonly open: boolean;
  /** says something; nothing happens if it isn't open */
  send(text: string): void;
  close(): void;
  /** cuts it as a pulled cable would */
  drop(): void;
}
/** What a connection tells. `closed` comes once, also when it couldn't be made. Nothing comes before `Connect` has
 *  answered. */
export interface ConnectionEvents { opened(): void; message(text: string): void; closed(): void }
/** Opens a connection. An address that can't be one is thrown. */
export type Connect = (url: string, on: ConnectionEvents) => Connection;

/** The teacher's laptop's answer: its body (checked by the caller), or the error it named. */
export type Sent = { ok: true; body: unknown } | { ok: false; status: number; error?: HttpError };

export interface At { host: string; port: number }
export interface Name { id: string; name: string; email?: string }

/** An open exam, and the computer it is on. `teacherKey`: the licensed teacher's key, which this exam's messages
 *  must be signed with (F-44); none: a development build's teacher. */
export interface Found extends Beacon { host: string; heardAt: number; teacherKey?: string }

/** A file the teacher gives: its bytes, with the size it is said to have — or nothing. */
export type FetchGiven = (file: FileMeta) => Promise<Uint8Array | undefined>;

/** The requests a lab computer makes to the teacher's laptop. */
export interface TeacherLaptop {
  /** the exams open on a computer whose name or address was typed in; none if it can't be reached */
  examsAt(host: string, port: number | undefined, trust: Trust, now: () => number): Promise<Found[]>;
  /** the class list of an exam, to pick a name from (F-02) */
  namesOf(exam: At & { runId: string }): Promise<Name[]>;
  /** a file the teacher gives every student (F-33) */
  given(at: At, runId: string, token: string, file: FileMeta): Promise<Uint8Array | undefined>;
  /** the files of a backup or a hand-in; `attach`: the listed ones that go with it. Fails with no contact */
  send(at: At, upload: Upload, folder: string, attach: FileMeta[]): Promise<Sent>;
  /** what this computer has installed (F-31a). False: tell it again later */
  installed(at: At, token: string, report: Inventory): Promise<boolean>;
}

/** The exams that are announced on the classroom network (F-01). */
export interface ExamsNearby {
  readonly port: number | undefined;
  start(): Promise<void>;
  stop(): Promise<void>;
  found(): Found[];
  onChange(listener: () => void): () => void;
}
