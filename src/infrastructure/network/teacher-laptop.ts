/**
 * The teacher's laptop over the network, from a lab computer (architecture §2.7, §2.9): the WebSocket, and the
 * requests of the contract's routes.
 */
import { openAsBlob } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { PORTS, ROUTES, TOKEN_HEADER, errorOf, urlOf } from '@contracts/network/http';
import { PROTOCOL_VERSION, type FileMeta, type Inventory, type Upload } from '@contracts/network/messages';
import type { At, Connect, Found, Name, Sent, TeacherLaptop } from '@application/ports/teacher-laptop';
import type { Trust } from '@domain/trust/licence';
import { listed } from './discovery';

const ASK_MS = 3000;

/** Opens the protocol's WebSocket. */
export const connect: Connect = (url, on) => {
  const ws = new WebSocket(url);
  ws.on('open', () => on.opened());
  ws.on('message', (data) => on.message(String(data)));
  // (an error is always followed by `close`)
  ws.on('error', () => undefined);
  ws.on('close', () => on.closed());
  return {
    get open() {
      return ws.readyState === WebSocket.OPEN;
    },
    send: (text) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(text);
    },
    close: () => ws.close(),
    drop: () => ws.terminate(),
  };
};

export class HttpTeacherLaptop implements TeacherLaptop {
  /** `request`: a test can stand in for the network here */
  constructor(private readonly request: typeof fetch = (...args) => fetch(...args)) {}

  async examsAt(host: string, port: number = PORTS.classroom, trust: Trust, now: () => number): Promise<Found[]> {
    try {
      // the name is looked up first: an announcement counts only when it comes from one of the addresses in it
      const address = await lookup(host, { family: 4 }).then((found) => found.address, () => host);
      const res = await this.request(urlOf({ host: address, port }, 'exams'), { signal: AbortSignal.timeout(ASK_MS) });
      const exams = ROUTES.exams.reply.safeParse(await res.json());
      return exams.success ? exams.data.filter((e) => e.v === PROTOCOL_VERSION).flatMap((e) => listed(e, trust, address, now()) ?? []) : [];
    } catch {
      return [];
    }
  }

  async namesOf(exam: At & { runId: string }): Promise<Name[]> {
    const res = await this.request(urlOf(exam, 'students', { run: exam.runId }), { signal: AbortSignal.timeout(ASK_MS) });
    const list = res.ok ? ROUTES.students.reply.safeParse(await res.json()) : undefined;
    return list?.success ? list.data.students : [];
  }

  async given(at: At, runId: string, token: string, file: FileMeta): Promise<Uint8Array | undefined> {
    const res = await this.request(urlOf(at, 'given', { run: runId, name: file.name }), { headers: { [TOKEN_HEADER]: token } });
    // (no more is read than the file is said to be: a computer in between can't fill this one's memory)
    if (!res.ok || Number(res.headers.get('content-length') ?? file.bytes) !== file.bytes) return undefined;
    return new Uint8Array(await res.arrayBuffer());
  }

  /** Who and what first, then each file (the server's POST /upload). */
  async send(at: At, upload: Upload, folder: string, attach: FileMeta[]): Promise<Sent> {
    const form = new FormData();
    form.set('meta', JSON.stringify(upload));
    const going = new Set(attach.map((f) => f.name));
    let bytes = 0;
    for (const [i, file] of upload.files.entries()) {
      if (!going.has(file.name)) continue;
      form.set(`f${i}`, await openAsBlob(join(folder, ...file.name.split('/'))), 'file');
      bytes += file.bytes;
    }
    // a laptop that takes the connection and then says nothing doesn't hold the hand-in up for minutes: a minute,
    // and what a slow network (1 MB a second) needs for these files
    const res = await this.request(urlOf(at, 'upload'), { method: 'POST', body: form, signal: AbortSignal.timeout(60_000 + Math.ceil(bytes / 1000)) });
    if (res.ok) return { ok: true, body: await res.json() };
    return { ok: false, status: res.status, error: errorOf(res.status, await res.json().catch(() => undefined)) };
  }

  async installed(at: At, token: string, report: Inventory): Promise<boolean> {
    try {
      const res = await this.request(urlOf(at, 'inventory'), {
        method: 'POST', headers: { 'content-type': 'application/json', [TOKEN_HEADER]: token }, signal: AbortSignal.timeout(5000), body: JSON.stringify(report),
      });
      return res.status < 500;
    } catch {
      return false;
    }
  }
}
