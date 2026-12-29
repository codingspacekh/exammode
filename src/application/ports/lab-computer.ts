/**
 * A lab computer, as the lock and the exam's apps need it (architecture §2.4, §2.5): its processes and windows, its
 * keyboard, its apps' own exam settings. Real Windows in src/infrastructure/windows; plain data in the tests.
 */
import type { Ask, Reply } from '@contracts/guard/channel';
import type { Machine } from '@domain/lockdown/checks';
import type { LauncherIo } from '@domain/profiles/find';
import type { ProcInfo } from '@domain/profiles/match';

export type Proc = ProcInfo & { titles: string[] };

/** The computer's processes, as the process guard needs them. */
export interface Procs {
  /** every process. `withFacts`: with who made each program, which costs a second for a program not seen before */
  list(withFacts: boolean): Promise<Proc[]>;
  /** is who made this program known already? */
  known(image: string): boolean;
  terminate(pid: number): Promise<boolean>;
}

/** An app's own settings for an exam, in a folder of their own outside the Exam folder (§2.10). */
export interface AppSettings {
  make(folder: string): Promise<void>;
  /** the app's own settings file */
  write(folder: string, settings: object): Promise<void>;
  /** copies the student's extensions whose name is `wanted`; `home`: the student's own folder, if Windows says */
  copyExtensions(folder: string, home: string | undefined, wanted: (name: string) => boolean): Promise<void>;
}

/** The keys that are swallowed during an exam (F-14). */
export interface Keyboard {
  start(): Promise<void>;
  stop(): Promise<void>;
  /** the exam bar's window, for the keys that are swallowed only on it */
  setBar(hwnd: bigint): void;
}

export interface LabComputer {
  readonly procs: Procs;
  readonly keyboard: Keyboard;
  readonly launcher: LauncherIo;
  readonly settings: AppSettings;
  /** how many screens are plugged in */
  displays(): number;
  clearClipboard(): void;
  remoteSession(): Promise<boolean>;
  machine(): Promise<Machine>;
  /** the process whose window is in front; 0 if none */
  foregroundPid(): Promise<number>;
  /** maximises these processes' windows and brings one of them to the front */
  focus(pids: number[]): Promise<boolean>;
  /** the SID of the account ExamMode runs in */
  account(): Promise<string | undefined>;
  /** a computer's address, from its name: the firewall takes no names */
  addressOf(host: string): Promise<string>;
  /** where an app's settings for a run are kept */
  settingsOf(runId: string, app: string): string;
  /** removes every app's settings for a run */
  removeSettings(runId: string): Promise<void>;
}

/** ExamMode Guard, as ExamMode asks it. */
export interface GuardPort { ask(question: Ask): Promise<Reply> }
