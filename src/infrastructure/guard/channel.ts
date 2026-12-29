/**
 * How ExamMode talks to the Guard (architecture §2.4): one JSON message a line each way, over a port that only
 * this computer can reach (127.0.0.1). Not a named pipe: Node can't say who may open one, and one made by a
 * service can't be written to by an ordinary account — which the lab's may be (Q12). A caller is heard only if the
 * process at the other end of its connection is ExamMode — the Guard looks that up itself; and only who locked can
 * unlock (the secret). ExamMode looks, too, before it says anything: another program could listen on that port while
 * the Guard is away, and be told the secret. Messages: lock (what to lock for: the Guard makes the plan), unlock, status, watch.
 */
import { createConnection, createServer, type Server, type Socket } from 'node:net';
import { z } from 'zod';
import type { Change } from '@domain/lockdown/journal';
import type { LockAsk } from '@domain/lockdown/plan';
import { GUARD_PORT, request, type Ask, type Body, type Reply, type Request, type Watched } from '@contracts/guard/channel';
import type { GuardService } from '@application/ports/guard';
import type { GuardPort } from '@application/ports/lab-computer';

export type { Ask, Reply, Request };

/** Where the Guard listens: a port of this computer's own, or (in the tests) a socket file. */
export type Endpoint = string | { host: string; port: number };
export const GUARD: Endpoint = { host: '127.0.0.1', port: GUARD_PORT };

const id = z.int().nonnegative();

/** The longest message, far more than any of them is; how long a connection may say nothing; and how many there are
 *  at once. Any program on the computer can connect: none can fill the Guard's memory, or stay for ever. */
export const MAX_LINE = 64 * 1024;
const QUIET_MS = 60_000;
const MAX_CONNECTIONS = 100;

/** Reads a stream of lines, however they were cut on the way. One that is too long ends the connection. */
function lines(socket: Socket, each: (line: string) => void): void {
  let rest = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    const parts = (rest + chunk).split('\n');
    rest = parts.pop() ?? '';
    if (rest.length > MAX_LINE || parts.some((line) => line.length > MAX_LINE)) return void socket.destroy(new Error('That message is too long'));
    for (const line of parts) if (line.trim() !== '') each(line);
  });
}

/** Who is at the other end of a connection, as the Guard itself found out — not as the caller says. */
export interface Caller { pid: number; image: string }

/** The Guard's end.
 *  `callerOf`: the process at the other end, if it is the installed ExamMode.exe (D10) — found from the connection
 *  itself; what the caller says its process is (`claimed`) is only for where the system can't tell (the tests).
 *  `planFor`: the changes for what was asked: the Guard makes the plan, a caller never hands it one. */
export function serve(guard: GuardService, at: Endpoint, callerOf: (socket: Socket, claimed: number) => Caller | undefined, planFor: (ask: LockAsk, caller: Caller) => Change[], quietMs = QUIET_MS): Promise<Server> {
  const server = createServer((socket) => {
    socket.on('error', () => undefined);
    socket.setTimeout(quietMs, () => socket.destroy());
    const say = (reply: Reply): void => void socket.write(`${JSON.stringify(reply)}\n`);
    lines(socket, (line) => {
      let raw: unknown;
      try {
        raw = JSON.parse(line);
      } catch {
        return say({ id: 0, ok: false, why: 'invalid' });
      }
      const parsed = request.safeParse(raw);
      const asked = z.object({ id }).safeParse(raw);
      if (!parsed.success) return say({ id: asked.success ? asked.data.id : 0, ok: false, why: 'invalid' });
      const msg = parsed.data;
      const caller = callerOf(socket, msg.pid);
      if (!caller) return say({ id: msg.id, ok: false, why: 'notExamMode' });
      void answer(guard, msg, caller, planFor).then((reply) => say({ id: msg.id, ...reply }), (error) => say({ id: msg.id, ok: false, why: 'failed', detail: String(error) }));
    });
  });
  server.maxConnections = MAX_CONNECTIONS;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    if (typeof at === 'string') server.listen(at, () => resolve(server));
    else server.listen(at.port, at.host, () => resolve(server));
  });
}

async function answer(guard: GuardService, msg: Request, caller: Caller, planFor: (ask: LockAsk, caller: Caller) => Change[]): Promise<Body> {
  switch (msg.type) {
    case 'lock': return guard.lock(planFor(msg.lock, caller), msg.secret);
    case 'unlock': return guard.unlock(msg.secret);
    case 'status': return { ok: true, ...(await guard.status()) };
    case 'watch': {
      // (the process that is watched is the one that asked, as the Guard saw it)
      const watched: Watched = { pid: caller.pid, runId: msg.runId, token: msg.token, instanceId: msg.instanceId, pc: msg.pc, teacher: msg.teacher };
      return guard.watch(watched, msg.secret);
    }
  }
}

export interface ClientOptions {
  timeoutMs?: number;
  /** is it the Guard at the other end? As the system says, not as it says itself. None: it isn't asked (the tests) */
  isGuard?: (socket: Socket) => Promise<boolean>;
}

/** ExamMode's end: one question, one answer. Fails if the Guard isn't there, or it isn't the Guard that is. */
export class GuardClient implements GuardPort {
  private next = 1;

  constructor(private readonly at: Endpoint = GUARD, private readonly pid: number = process.pid, private readonly options: ClientOptions = {}) {}

  ask(question: Ask): Promise<Reply> {
    const msg = { ...question, id: this.next++, pid: this.pid };
    return new Promise((resolve, reject) => {
      const socket = typeof this.at === 'string' ? createConnection(this.at) : createConnection(this.at.port, this.at.host);
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error('The Guard didn\'t answer'));
      }, this.options.timeoutMs ?? 30_000);
      const done = (act: () => void): void => {
        clearTimeout(timer);
        socket.destroy();
        act();
      };
      socket.on('error', (error) => done(() => reject(error)));
      socket.on('connect', () => {
        // (nothing is said before: the secret is in the question)
        void (this.options.isGuard?.(socket) ?? Promise.resolve(true)).catch(() => false).then((isGuard) => {
          if (isGuard) socket.write(`${JSON.stringify(msg)}\n`);
          else done(() => reject(new Error('What answers on the Guard\'s port isn\'t the Guard')));
        });
      });
      socket.on('close', () => done(() => reject(new Error('The Guard closed the connection'))));
      lines(socket, (line) => done(() => {
        // (whatever answers on that port: only a reply is taken as one)
        try {
          const reply = JSON.parse(line) as Reply | null;
          if (reply === null || typeof reply !== 'object' || typeof reply.ok !== 'boolean') throw new Error('not a reply');
          resolve(reply);
        } catch {
          reject(new Error('The Guard\'s answer couldn\'t be read'));
        }
      }));
    });
  }
}
