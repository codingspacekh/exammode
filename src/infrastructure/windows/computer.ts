/**
 * This lab computer (application/ports/lab-computer): its processes, windows, keyboard and account through Windows,
 * its apps started and their exam settings kept on its disk. Glue: its parts are proven one by one by the windows
 * tests.
 */
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { access, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { LabComputer } from '@application/ports/lab-computer';
import { appSettings } from '../fs/app-settings';
import { KeyboardHook } from './keyboard';
import { factsKnown, focus, foregroundPid, listProcesses, machine, remoteSession, terminate } from './processes';
import { run } from './run';

export interface WindowsComputerOptions {
  /** how many screens are plugged in, and the clipboard: Electron's to say */
  displays: () => number;
  clearClipboard: () => void;
  /** where each app's own settings for the exam are kept, outside the Exam folder */
  profiles: string;
}

export function windowsComputer({ displays, clearClipboard, profiles }: WindowsComputerOptions): LabComputer {
  return {
    procs: { list: listProcesses, known: factsKnown, terminate },
    keyboard: new KeyboardHook(),
    settings: appSettings,
    launcher: {
      env: process.env as Record<string, string>,
      exists: (path) => access(path).then(() => true, () => false),
      list: (folder) => readdir(folder).catch(() => []),
      // started as itself, in the Exam folder — never through a command line, where a word of the exam's could
      // be read as a command. Its window is maximised when it is brought to the front (under the exam bar, as the
      // work area ends there)
      start: async (exe, args, folder) => void spawn(exe, args, { cwd: folder, detached: true, stdio: 'ignore' }).on('error', () => undefined).unref(),
    },
    displays, clearClipboard, remoteSession, machine, foregroundPid, focus,
    account: async () => /"(S-1-[\d-]+)"/.exec((await run('whoami.exe', ['/user', '/fo', 'csv', '/nh'])).out)?.[1],
    addressOf: (host) => lookup(host, { family: 4 }).then((found) => found.address, () => host),
    settingsOf: (runId, app) => join(profiles, runId, app.replace(/[^\w.-]/g, '_')),
    removeSettings: (runId) => rm(join(profiles, runId), { recursive: true, force: true, maxRetries: 3 }),
  };
}
