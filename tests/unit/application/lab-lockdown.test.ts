import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ask, Body, Reply } from '@contracts/guard/channel';
import { builtin } from '@domain/profiles/builtin';
import { customApp } from '@domain/profiles/match';
import type { LabComputer, Proc } from '@application/ports/lab-computer';
import { LabLockdown } from '@application/student/lab-lockdown';
import type { LockInfo, OpenApp } from '@application/student/lockdown';

/** The lock's own rules, on a lab computer made of plain data: what is asked of Windows and of the Guard, and when. */
const EXAM_MODE = 'C:\\Program Files\\ExamMode\\ExamMode.exe';
const GUARD = 'C:\\Program Files\\ExamMode\\ExamModeGuard.exe';
const WORD = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TOOL = 'C:\\Tools\\tool.exe';

const proc = (pid: number, image: string, over: Partial<Proc> = {}): Proc => ({ pid, parentPid: 1, image, hasWindow: true, titles: ['A window'], ...over });
const word = (pid: number, title = 'Report.docx - Word') => proc(pid, WORD, { signer: 'Microsoft Corporation', product: 'Microsoft Office', titles: [title] });

function lab() {
  const did: string[] = [];
  const computer = {
    running: [] as Proc[], front: 0, screens: 1, sid: 'S-1-5-21-1-2-3-1001' as string | undefined, focusWorks: true, hookFails: false,
    started: [] as { exe: string; folder: string }[],
  };
  const windows: LabComputer = {
    procs: {
      list: async () => [...computer.running],
      known: () => true,
      terminate: async (pid) => {
        did.push(`close ${pid}`);
        computer.running = computer.running.filter((p) => p.pid !== pid);
        return true;
      },
    },
    keyboard: {
      start: async () => {
        if (computer.hookFails) throw new Error('Windows didn\'t take the keyboard hook');
        did.push('keys on');
      },
      stop: async () => void did.push('keys off'),
      setBar: (hwnd) => void did.push(`bar ${hwnd}`),
    },
    launcher: {
      env: { ProgramFiles: 'C:\\Program Files' },
      exists: async (path) => path === WORD || path === TOOL,
      list: async () => [],
      start: async (exe, _args, folder) => void computer.started.push({ exe, folder }),
    },
    settings: { make: async (folder) => void did.push(`settings ${folder}`), write: async () => undefined, copyExtensions: async () => undefined },
    displays: () => computer.screens,
    clearClipboard: () => void did.push('clipboard'),
    remoteSession: async () => false,
    machine: async () => ({ manufacturer: 'Dell Inc.', model: 'OptiPlex', bios: '' }),
    foregroundPid: async () => computer.front,
    focus: async (pids) => {
      did.push(`front ${pids.join()}`);
      if (computer.focusWorks) computer.front = pids[0]!;
      return computer.focusWorks;
    },
    account: async () => computer.sid,
    addressOf: async (host) => (host === 'ms-leak-mac' ? '10.0.0.2' : host),
    settingsOf: (runId, app) => `${runId}/${app}`,
    removeSettings: async (runId) => void did.push(`remove settings ${runId}`),
  };
  const guard = { asked: [] as Ask[], answers: {} as Partial<Record<Ask['type'], Body>>, gone: false };
  const lockdown = new LabLockdown(windows, {
    ask: async (question) => {
      if (guard.gone) throw new Error('connect ECONNREFUSED');
      guard.asked.push(question);
      did.push(`guard ${question.type}`);
      return { id: 1, ...(guard.answers[question.type] ?? { ok: true }) } as Reply;
    },
  }, { examMode: EXAM_MODE, guard: GUARD });
  const told = { closed: [] as string[], apps: [] as OpenApp[][], trouble: [] as string[] };
  const events = { closed: (a: { name: string }) => void told.closed.push(a.name), apps: (open: OpenApp[]) => void told.apps.push(open), trouble: (what: string) => void told.trouble.push(what) };
  return { computer, windows, guard, lockdown, told, events, did };
}

const INFO: LockInfo = {
  runId: 'run-1', teacher: { host: 'ms-leak-mac', port: 47800 }, websites: false, token: 't-1', instanceId: 'i-1', pc: 'PC-07',
  apps: [builtin('word')!, customApp(TOOL)], examFolder: 'C:\\Exam\\Sokha',
};
/** one look at the processes */
const look = () => vi.advanceTimersByTimeAsync(500);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('F-04 F-05 the checks before the lock', () => {
  it('say what is wrong, and which apps will be closed; nothing is changed', async () => {
    const { computer, lockdown, guard, did } = lab();
    computer.running = [proc(10, CHROME, { product: 'Google Chrome' })];
    expect(await lockdown.check()).toMatchObject({ ok: true, toClose: [{ name: 'Google Chrome', pids: [10] }] });
    computer.screens = 2;
    guard.gone = true;
    const again = await lockdown.check();
    expect(again.checks.filter((c) => !c.ok).map((c) => c.check)).toEqual(['guard', 'oneScreen']);
    expect(did).toEqual(['guard status']);
  });
});

describe('F-07 the lock', () => {
  it('closes the apps, empties the clipboard, then asks the Guard — which is told what for, never how', async () => {
    const { computer, lockdown, guard, events, did } = lab();
    computer.running = [proc(10, CHROME), word(20)];
    expect(await lockdown.lock(INFO, events)).toBeUndefined();
    expect(did).toEqual(['close 10', 'clipboard', 'guard lock', 'guard watch', 'keys on']);
    const [lock, watch] = guard.asked;
    // the teacher by address, and only the apps the Guard has a profile for
    expect(lock).toMatchObject({ type: 'lock', lock: { runId: 'run-1', userSid: 'S-1-5-21-1-2-3-1001', teacher: { address: '10.0.0.2', port: 47800 }, websites: false, profiles: ['word'] } });
    expect(watch).toMatchObject({ type: 'watch', runId: 'run-1', token: 't-1', pc: 'PC-07' });
    expect((lock as { secret: string }).secret).toMatch(/^[\w-]{32}$/);
    await lockdown.unlock();
  });

  it('says in words why it couldn\'t, and leaves nothing half locked', async () => {
    const { computer, lockdown, guard, events, did } = lab();
    guard.answers.lock = { ok: false, why: 'locked' };
    expect(await lockdown.lock(INFO, events)).toMatch(/still locked from an exam/);
    guard.answers.lock = { ok: false, why: 'failed', detail: 'the firewall is busy' };
    expect(await lockdown.lock(INFO, events)).toBe('This computer couldn\'t be locked (the firewall is busy). Tell your teacher.');
    computer.sid = undefined;
    expect(await lockdown.lock(INFO, events)).toMatch(/account can't be read/);
    expect(did).not.toContain('keys on');
    // locked by the Guard, but without the keyboard hook: put back
    computer.sid = 'S-1-5-21-1-2-3-1001';
    guard.answers.lock = undefined;
    computer.hookFails = true;
    expect(await lockdown.lock(INFO, events)).toMatch(/didn't take the keyboard hook/);
    expect(guard.asked.at(-1)!.type).toBe('unlock');
  });

  it('F-12 an app opened during the exam is closed and said; the exam\'s own apps stay and are shown', async () => {
    const { computer, lockdown, events, told } = lab();
    await lockdown.lock(INFO, events);
    computer.running = [word(20, '*Report.docx - Word'), proc(30, CHROME, { product: 'Google Chrome' })];
    computer.front = 20;
    await look();
    expect(told.closed).toEqual(['Google Chrome']);
    expect(told.apps.at(-1)).toEqual([{ id: 'word', front: true, title: '*Report.docx - Word', unsaved: 'Report.docx' }]);
    // told again only when something changed
    await look();
    expect(told.apps).toHaveLength(1);
    await lockdown.unlock();
  });
});

describe('F-11 the exam\'s apps from the bar', () => {
  it('one is started in the Exam folder and brought to the front once its window is there; then it is only brought forward', async () => {
    const { computer, lockdown, events, did } = lab();
    await lockdown.lock(INFO, events);
    expect(await lockdown.openApp('word')).toBeUndefined();
    expect(computer.started).toEqual([{ exe: WORD, folder: 'C:\\Exam\\Sokha' }]);
    expect(did).toContain('settings run-1/word');
    computer.running = [word(20)];
    await look();
    expect(computer.front).toBe(20);
    expect(await lockdown.openApp('word')).toBeUndefined();
    expect(computer.started).toHaveLength(1);
    await lockdown.unlock();
  });

  it('a window Windows won\'t bring forward is tried for a few seconds, not for ever', async () => {
    const { computer, lockdown, events, did } = lab();
    await lockdown.lock(INFO, events);
    computer.focusWorks = false;
    await lockdown.openApp('word');
    computer.running = [word(20)];
    for (let i = 0; i < 30; i++) await look();
    expect(did.filter((d) => d === 'front 20')).toHaveLength(10);
    await lockdown.unlock();
  });

  it('one that isn\'t the exam\'s, or isn\'t on this computer, isn\'t started', async () => {
    const { computer, lockdown, events, windows } = lab();
    expect(await lockdown.openApp('word')).toBe('failed');
    await lockdown.lock(INFO, events);
    expect(await lockdown.openApp('excel')).toBe('failed');
    windows.launcher.exists = async () => false;
    expect(await lockdown.openApp('word')).toBe('notInstalled');
    expect(computer.started).toEqual([]);
    await lockdown.unlock();
  });
});

describe('F-21 the unlock', () => {
  it('closes the exam\'s apps, removes their settings, frees the keys, and asks the Guard with the same secret', async () => {
    const { computer, lockdown, guard, events, did } = lab();
    await lockdown.lock(INFO, events);
    const { secret } = guard.asked[0] as { secret: string };
    computer.running = [word(20)];
    await look();
    did.length = 0;
    expect(await lockdown.unlock()).toBeUndefined();
    expect(did).toEqual(['close 20', 'remove settings run-1', 'keys off', 'clipboard', 'guard unlock']);
    expect(guard.asked.at(-1)).toEqual({ type: 'unlock', secret });
    // nothing is locked now: the Guard isn't asked again, and no more looks are taken
    did.length = 0;
    expect(await lockdown.unlock()).toBeUndefined();
    computer.running = [proc(30, CHROME)];
    await look();
    expect(did).toEqual(['keys off', 'clipboard']);
  });

  it('one that failed keeps the secret, so that asking again tries again', async () => {
    const { lockdown, guard, events } = lab();
    await lockdown.lock(INFO, events);
    guard.answers.unlock = { ok: false, why: 'failed', detail: '1 change couldn\'t be undone yet' };
    expect(await lockdown.unlock()).toBe('This computer couldn\'t be put back as it was (1 change couldn\'t be undone yet).');
    guard.answers.unlock = undefined;
    expect(await lockdown.unlock()).toBeUndefined();
    expect(guard.asked.filter((a) => a.type === 'unlock')).toHaveLength(2);
  });
});
