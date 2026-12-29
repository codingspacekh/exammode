import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { GuardClient } from '@infrastructure/guard/channel';
import { onlySystem, ownerOf, systemFolder } from '@infrastructure/windows/acl';
import { runsProgram } from '@infrastructure/windows/program';
import { powershell, run } from '@infrastructure/windows/run';
import { ownerOfConnection } from '@infrastructure/windows/tcp';

/** The Guard's channel on a real Windows: who is really calling, and a journal folder nobody else can write. */
const home = mkdtempSync(join(tmpdir(), 'exammode-channel-'));
const children: ChildProcess[] = [];
afterAll(() => {
  for (const child of children) child.kill();
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const freePort = (): Promise<number> => new Promise((resolve) => {
  const server = createServer();
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as AddressInfo;
    server.close(() => resolve(port));
  });
});

/** A Guard that hears only `allow`, started as `npm run guard` would be. */
async function guardFor(allow: string): Promise<number> {
  const port = await freePort();
  const child = spawn(process.execPath, [join('node_modules', 'tsx', 'dist', 'cli.mjs'), 'src/guard/main.ts', '--allow', allow, '--port', String(port), '--journal', join(home, `journal-${port}.json`), '--no-relaunch'], { stdio: ['ignore', 'pipe', 'inherit'] });
  children.push(child);
  await new Promise<void>((resolve, reject) => {
    child.once('exit', (code) => reject(new Error(`The Guard stopped (${code})`)));
    child.stdout!.on('data', (data) => String(data).includes('is ready') && resolve());
  });
  return port;
}

describe('§2.4 the Guard knows who is calling', () => {
  it('Windows says which process owns a connection on this computer', async () => {
    const server = createServer();
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as AddressInfo;
    const socket = connect(port, '127.0.0.1');
    await new Promise((r) => socket.once('connect', r));
    expect(await ownerOfConnection(socket.localPort!, port)).toBe(process.pid);
    expect(await ownerOfConnection(1, port)).toBeUndefined();
    socket.destroy();
    server.close();
  });

  it('a program that says it is ExamMode — with ExamMode\'s own process number — is not heard', async () => {
    // "ExamMode" here is Notepad, and it is running
    const notepad = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'notepad.exe');
    const real = spawn(notepad, [], { stdio: 'ignore' });
    children.push(real);
    await new Promise((r) => setTimeout(r, 1500));
    const port = await guardFor(notepad);
    // this test isn't Notepad, whatever it says
    const liar = new GuardClient({ host: '127.0.0.1', port }, real.pid);
    expect(await liar.ask({ type: 'status' })).toMatchObject({ ok: false, why: 'notExamMode' });
    expect(await liar.ask({ type: 'unlock', secret: 'x' })).toMatchObject({ ok: false, why: 'notExamMode' });
  }, 60_000);

  it('the program the Guard is for is heard, whatever number it gives', async () => {
    // "ExamMode" here is this test's own program (node)
    const port = await guardFor(process.execPath);
    expect(await new GuardClient({ host: '127.0.0.1', port }, 1).ask({ type: 'status' })).toMatchObject({ ok: true, locked: false });
  }, 60_000);
});

describe('§2.4 ExamMode knows who answers', () => {
  const system32 = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
  /** `services.exe`: the system's own, which an ordinary account may not open */
  const servicesPid = async () => Number((await powershell('(Get-Process services).Id')).out);
  const isProgram = (path: string) => async (socket: { remotePort?: number; localPort?: number }) => {
    const pid = await ownerOfConnection(socket.remotePort!, socket.localPort!);
    return pid !== undefined && runsProgram(pid, path);
  };

  it('Windows says which program a process runs, the system\'s processes too', async () => {
    expect(await runsProgram(process.pid, process.execPath)).toBe(true);
    expect(await runsProgram(process.pid, join(system32, 'notepad.exe'))).toBe(false);
    expect(await runsProgram(await servicesPid(), join(system32, 'services.exe'))).toBe(true);
    expect(await runsProgram(process.pid, 'C:\\not\\there.exe')).toBe(false);
  });

  it('… and says it to an account that isn\'t an administrator, as a lab\'s may be', async () => {
    const user = 'exammode-test';
    const folder = 'C:\\Users\\Public\\exammode-test';
    // (14 letters at most: with more, `net user` asks a question)
    const password = `Ex-9${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}Z!`;
    mkdirSync(folder, { recursive: true });
    expect(await run('net.exe', ['user', user, password, '/add'])).toMatchObject({ ok: true });
    try {
      // (the two files that ask Windows have no imports from the project: Node runs them as they are)
      const file = (name: string) => JSON.stringify(pathToFileURL(resolve('src/infrastructure/windows', name)).href);
      writeFileSync(join(folder, 'ask.mjs'), `
        import { writeFileSync } from 'node:fs';
        import { execFileSync } from 'node:child_process';
        import { connect } from 'node:net';
        const said = {};
        try {
          const { runsProgram } = await import(${file('program.ts')});
          const { ownerOfConnection } = await import(${file('tcp.ts')});
          try { execFileSync('net', ['session'], { stdio: 'ignore' }); said.administrator = true; } catch { said.administrator = false; }
          said.system = await runsProgram(${await servicesPid()}, ${JSON.stringify(join(system32, 'services.exe'))});
          const socket = connect(Number(process.argv[2]), '127.0.0.1');
          await new Promise((resolve, reject) => socket.once('connect', resolve).once('error', reject));
          const pid = await ownerOfConnection(socket.remotePort, socket.localPort);
          said.pid = pid;
          said.guard = pid !== undefined && await runsProgram(pid, process.argv[3]);
          said.other = pid !== undefined && await runsProgram(pid, ${JSON.stringify(join(system32, 'notepad.exe'))});
          socket.destroy();
        } catch (error) { said.error = String(error); }
        writeFileSync(${JSON.stringify(join(folder, 'said.json'))}, JSON.stringify(said));
      `);
      await run('icacls.exe', [folder, '/grant', `${user}:(OI)(CI)M`]);
      const server = createServer((socket) => void socket.on('error', () => undefined));
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      const { port } = server.address() as AddressInfo;
      const started = await powershell(`$p = ConvertTo-SecureString '${password}' -AsPlainText -Force; $c = New-Object System.Management.Automation.PSCredential('${user}', $p); Start-Process -FilePath '${process.execPath}' -ArgumentList '"${join(folder, 'ask.mjs')}" ${port} "${process.execPath}"' -Credential $c -WorkingDirectory '${folder}' -Wait -WindowStyle Hidden`);
      server.close();
      console.log(`[as ${user}] ${started.out} ${started.err}`);
      const said = JSON.parse(readFileSync(join(folder, 'said.json'), 'utf8')) as Record<string, unknown>;
      expect(said).toEqual({ administrator: false, system: true, pid: process.pid, guard: true, other: false });
    } finally {
      await run('net.exe', ['user', user, '/delete']);
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }, 90_000);

  it('another program on the Guard\'s port is told nothing; the Guard is', async () => {
    const heard: string[] = [];
    const impostor = createServer((socket) => void socket.on('data', (data) => void heard.push(String(data))).on('error', () => undefined));
    await new Promise<void>((r) => impostor.listen(0, '127.0.0.1', r));
    const there = { host: '127.0.0.1', port: (impostor.address() as AddressInfo).port };
    await expect(new GuardClient(there, process.pid, { isGuard: isProgram(join(system32, 'notepad.exe')) }).ask({ type: 'unlock', secret: 's3cret' })).rejects.toThrow(/isn't the Guard/);
    impostor.close();
    expect(heard).toEqual([]);
    const port = await guardFor(process.execPath);
    expect(await new GuardClient({ host: '127.0.0.1', port }, process.pid, { isGuard: isProgram(process.execPath) }).ask({ type: 'status' })).toMatchObject({ ok: true });
  }, 60_000);
});

describe('§2.4 the journal\'s folder', () => {
  it('one that somebody else made first, or a link, or a journal of theirs, is moved aside and not believed', async () => {
    const root = mkdtempSync(join(home, 'data-'));
    const folder = join(root, 'ExamMode');
    const users = '*S-1-5-32-545';
    const theirs = async (path: string) => expect((await run('icacls.exe', [path, '/setowner', users])).ok).toBe(true);
    // a folder of an ordinary account's, with a journal in it
    mkdirSync(folder);
    writeFileSync(join(folder, 'journal.json'), 'planted');
    await theirs(folder);
    expect(await ownerOf(folder)).toBe('S-1-5-32-545');
    const first = await systemFolder(folder);
    expect(first).toMatchObject({ closed: true, aside: [expect.stringContaining('.not-ours-')] });
    expect(readdirSync(folder)).toEqual([]);
    expect(readFileSync(join(first.aside[0]!, 'journal.json'), 'utf8')).toBe('planted');
    // the Guard's own folder and journal stay — but not a file that is another account's
    writeFileSync(join(folder, 'journal.json'), 'ours');
    writeFileSync(join(folder, 'other.json'), 'planted');
    await theirs(join(folder, 'other.json'));
    expect((await systemFolder(folder)).aside).toHaveLength(1);
    expect(readFileSync(join(folder, 'journal.json'), 'utf8')).toBe('ours');
    expect((await systemFolder(folder)).aside).toEqual([]);
    // a link to a folder somewhere else: the link is moved, what it leads to isn't touched
    const elsewhere = join(root, 'elsewhere');
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, 'journal.json'), 'planted');
    const linked = join(root, 'Linked');
    symlinkSync(elsewhere, linked, 'junction');
    expect((await systemFolder(linked)).aside).toHaveLength(1);
    expect(readdirSync(linked)).toEqual([]);
    expect(readFileSync(join(elsewhere, 'journal.json'), 'utf8')).toBe('planted');
  }, 30_000);

  it('is the system\'s and the administrators\' alone: no other account can put a journal there', async () => {
    const folder = mkdtempSync(join(home, 'journal-'));
    expect(await onlySystem(folder)).toBe(true);
    const acl = (await run('icacls.exe', [folder])).out;
    console.log(`[acl] ${acl.replace(/\s+/g, ' ').trim()}`);
    expect(acl).toMatch(/NT AUTHORITY\\SYSTEM:\(OI\)\(CI\)\(F\)/);
    expect(acl).toMatch(/BUILTIN\\Administrators:\(OI\)\(CI\)\(F\)/);
    // (the folder's own path has "Users" in it; a test's folder also keeps the account that made it, an administrator)
    expect(acl).not.toMatch(/BUILTIN\\Users|Everyone|Authenticated Users|INTERACTIVE|CREATOR OWNER/);
  });
});
