/**
 * The Guard's channel (architecture §2.4): what ExamMode may ask the Guard and what it answers — one JSON message a
 * line each way, over a port only this computer can reach. Messages: lock (what to lock for: the Guard makes the
 * plan), unlock, status, watch. The transport is src/infrastructure/guard/channel.ts.
 */
import { z } from 'zod';
import { lockAsk } from '@domain/lockdown/plan';

/** Where the Guard listens on this computer (127.0.0.1). */
export const GUARD_PORT = 47802;

const id = z.int().nonnegative();
const pid = z.int().positive();
const text = z.string().min(1);
export const request = z.discriminatedUnion('type', [
  z.object({ id, pid, type: z.literal('lock'), lock: lockAsk, secret: text.max(200) }),
  z.object({ id, pid, type: z.literal('unlock'), secret: text.max(200) }),
  z.object({ id, pid, type: z.literal('status') }),
  z.object({ id, pid, type: z.literal('watch'), secret: text.max(200), runId: z.uuid(), token: text.max(200), instanceId: text.max(200), pc: text.max(80), teacher: z.object({ host: text.max(255), port: z.int().min(1).max(65_535) }) }),
]);
export type Request = z.infer<typeof request>;
/** A request as the caller writes it: the channel adds its number and the caller's process. */
export type Ask = Request extends infer R ? (R extends Request ? Omit<R, 'id' | 'pid'> : never) : never;

/** The Guard's answer to a lock, an unlock or a watch. */
export type Answer = { ok: true } | { ok: false; why: 'locked' | 'secret' | 'failed'; detail?: string };
export interface Status { locked: boolean; changes: number; watching?: number }
export type Body = Answer | ({ ok: true } & Status) | { ok: false; why: 'notExamMode' | 'invalid' };
export type Reply = { id: number } & Body;

/** The ExamMode the Guard watches, and what to tell the teacher's laptop if it stops (§2.7). */
export interface Watched { pid: number; runId: string; token: string; instanceId: string; pc: string; teacher: { host: string; port: number } }
