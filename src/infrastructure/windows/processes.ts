/**
 * The computer's processes, for the process guard and the checks (architecture §2.4 step 1, §2.5): which programs
 * run, which have a window on the screen and what its title says, who made them — and closing one. Windows calls
 * through koffi; the publisher and product name through one PowerShell call for many files, remembered by file.
 */
import { stat } from 'node:fs/promises';
import type * as Koffi from 'koffi';
import type { ProcInfo } from '@domain/profiles/match';
import { powershellJson } from './run';

interface Api {
  koffi: typeof Koffi.default;
  snapshot(): { pid: number; parentPid: number }[];
  imageOf(pid: number): string | null;
  /** every visible top-level window: its process and its title */
  windows(): { pid: number; title: string }[];
  terminate(pid: number): boolean;
  remoteSession(): boolean;
  /** the process whose window is in front */
  foregroundPid(): number;
  /** maximises these processes' windows and brings one to the front */
  focus(pids: number[]): boolean;
}
let api: Api | undefined;

async function load(): Promise<Api> {
  if (api) return api;
  const koffi = (await import('koffi')).default;
  const kernel32 = koffi.load('kernel32.dll');
  const user32 = koffi.load('user32.dll');
  const PROCESSENTRY32W = koffi.struct('PROCESSENTRY32W', {
    dwSize: 'uint32', cntUsage: 'uint32', th32ProcessID: 'uint32', th32DefaultHeapID: 'uintptr', th32ModuleID: 'uint32', cntThreads: 'uint32',
    th32ParentProcessID: 'uint32', pcPriClassBase: 'long', dwFlags: 'uint32', szExeFile: koffi.array('uint16', 260),
  });
  const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(void *hwnd, intptr lParam)');
  const CreateToolhelp32Snapshot = kernel32.func('void * __stdcall CreateToolhelp32Snapshot(uint32 flags, uint32 pid)');
  const Process32FirstW = kernel32.func('bool __stdcall Process32FirstW(void *snapshot, _Inout_ PROCESSENTRY32W *entry)');
  const Process32NextW = kernel32.func('bool __stdcall Process32NextW(void *snapshot, _Inout_ PROCESSENTRY32W *entry)');
  const OpenProcess = kernel32.func('void * __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
  const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *h)');
  const TerminateProcess = kernel32.func('bool __stdcall TerminateProcess(void *h, uint32 code)');
  const WaitForSingleObject = kernel32.func('uint32 __stdcall WaitForSingleObject(void *h, uint32 ms)');
  const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(void *h, uint32 flags, _Out_ void *buf, _Inout_ uint32 *size)');
  const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr lParam)');
  const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(void *hwnd)');
  const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32 *pid)');
  const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(void *hwnd, _Out_ void *buf, int max)');
  const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int index)');
  const GetForegroundWindow = user32.func('void * __stdcall GetForegroundWindow()');
  const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(void *hwnd)');
  const ShowWindow = user32.func('bool __stdcall ShowWindow(void *hwnd, int show)');
  const BringWindowToTop = user32.func('bool __stdcall BringWindowToTop(void *hwnd)');
  const AttachThreadInput = user32.func('bool __stdcall AttachThreadInput(uint32 from, uint32 to, bool attach)');
  const GetCurrentThreadId = kernel32.func('uint32 __stdcall GetCurrentThreadId()');
  const TH32CS_SNAPPROCESS = 0x2;
  const PROCESS_TERMINATE = 0x1;
  const SYNCHRONIZE = 0x100000;
  const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  const SM_REMOTESESSION = 0x1000;

  api = {
    koffi,
    snapshot() {
      const found: { pid: number; parentPid: number }[] = [];
      const snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
      if (!snap) return found;
      try {
        const entry: { dwSize: number; th32ProcessID?: number; th32ParentProcessID?: number } = { dwSize: koffi.sizeof(PROCESSENTRY32W) };
        for (let more = Process32FirstW(snap, entry); more; more = Process32NextW(snap, entry)) found.push({ pid: entry.th32ProcessID!, parentPid: entry.th32ParentProcessID! });
      } finally {
        CloseHandle(snap);
      }
      return found;
    },
    imageOf(pid) {
      const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (!h) return null;
      try {
        const buf = Buffer.alloc(2048);
        const size = [1024];
        return QueryFullProcessImageNameW(h, 0, buf, size) ? buf.toString('utf16le', 0, size[0]! * 2) : null;
      } finally {
        CloseHandle(h);
      }
    },
    windows() {
      const found: { pid: number; title: string }[] = [];
      const each = koffi.register((hwnd: unknown) => {
        if (IsWindowVisible(hwnd)) {
          const pid = [0];
          GetWindowThreadProcessId(hwnd, pid);
          const buf = Buffer.alloc(1024);
          const length = GetWindowTextW(hwnd, buf, 511);
          found.push({ pid: pid[0]!, title: buf.toString('utf16le', 0, Math.max(0, length) * 2) });
        }
        return true;
      }, koffi.pointer(EnumWindowsProc));
      try {
        EnumWindows(each, 0);
      } finally {
        koffi.unregister(each);
      }
      return found;
    },
    terminate(pid) {
      const h = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, false, pid);
      if (!h) return false;
      try {
        const ended = Boolean(TerminateProcess(h, 1));
        WaitForSingleObject(h, 3000);
        return ended;
      } finally {
        CloseHandle(h);
      }
    },
    remoteSession: () => GetSystemMetrics(SM_REMOTESESSION) !== 0,
    foregroundPid() {
      const hwnd = GetForegroundWindow();
      if (!hwnd) return 0;
      const pid = [0];
      GetWindowThreadProcessId(hwnd, pid);
      return pid[0]!;
    },
    focus(pids) {
      let done = false;
      /** Windows lets a program take the front only if it has the front's input (it was just clicked, say):
       *  for the moment of asking, this thread shares the input of the window that is in front now. */
      const toFront = (hwnd: unknown): boolean => {
        const front = GetForegroundWindow();
        const theirs = front ? GetWindowThreadProcessId(front, [0]) : 0;
        const mine = GetCurrentThreadId();
        const shared = theirs !== 0 && theirs !== mine && AttachThreadInput(mine, theirs, true);
        try {
          BringWindowToTop(hwnd);
          return Boolean(SetForegroundWindow(hwnd));
        } finally {
          if (shared) AttachThreadInput(mine, theirs, false);
        }
      };
      const each = koffi.register((hwnd: unknown) => {
        if (IsWindowVisible(hwnd)) {
          const pid = [0];
          GetWindowThreadProcessId(hwnd, pid);
          const titled = GetWindowTextW(hwnd, Buffer.alloc(8), 3) > 0;
          if (pids.includes(pid[0]!) && titled) {
            // SW_MAXIMIZE: under the exam bar, as the work area ends there
            ShowWindow(hwnd, 3);
            if (!done) done = toFront(hwnd);
          }
        }
        return true;
      }, koffi.pointer(EnumWindowsProc));
      try {
        EnumWindows(each, 0);
      } finally {
        koffi.unregister(each);
      }
      return done;
    },
  };
  return api;
}

export interface FileFacts { signer?: string; product?: string }

/** `CN=Microsoft Windows, O=Microsoft Corporation, …` → `Microsoft Windows`; a name with a comma is in quotes. */
export function commonName(subject: string): string | undefined {
  const found = /(?:^|,\s*)CN=(?:"([^"]+)"|([^,]+))/.exec(subject);
  return (found?.[1] ?? found?.[2])?.trim() || undefined;
}
/** One PowerShell for every signature: one each was far too slow (M0, finding 0). */
export function factsCommand(paths: string[]): string {
  // (PowerShell takes the curly quotes, which a folder's name may have, for quotes too)
  const list = paths.map((p) => `'${p.replace(/['‘’‚‛]/g, '$&$&')}'`).join(',');
  return `@(${list}) | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Get-AuthenticodeSignature -LiteralPath $_ } | Select-Object Path,@{n='Status';e={"$($_.Status)"}},@{n='Subject';e={$_.SignerCertificate.Subject}},@{n='Product';e={(Get-Item -LiteralPath $_.Path).VersionInfo.ProductName}}`;
}

const facts = new Map<string, { stamp: number; facts: FileFacts }>();

/** Who made these programs, and what they call themselves: asked once per file (and again only if it changed). */
export async function fileFacts(paths: string[]): Promise<Map<string, FileFacts>> {
  const stamps = new Map<string, number>();
  for (const path of new Set(paths)) stamps.set(path, await stat(path).then((s) => s.mtimeMs, () => 0));
  const unknown = [...stamps].filter(([path, stamp]) => facts.get(path)?.stamp !== stamp).map(([path]) => path);
  if (unknown.length > 0) {
    type Row = { Path: string; Status: string | null; Subject: string | null; Product: string | null };
    const rows = await powershellJson<Row[] | Row>(factsCommand(unknown));
    for (const row of rows ? [rows].flat() : []) {
      // the publisher only of a signature that holds: its certificate's common name
      const signer = row.Status === 'Valid' ? commonName(row.Subject ?? '') : undefined;
      facts.set(row.Path, { stamp: stamps.get(row.Path) ?? 0, facts: { ...(signer ? { signer } : {}), ...(row.Product ? { product: row.Product } : {}) } });
    }
    // a file that couldn't be asked about is remembered as unknown, not asked about every half second
    for (const path of unknown) if (!facts.has(path) || facts.get(path)!.stamp !== stamps.get(path)) facts.set(path, { stamp: stamps.get(path) ?? 0, facts: {} });
  }
  return new Map([...stamps.keys()].map((path) => [path, facts.get(path)?.facts ?? {}]));
}

/** Is the publisher and product name of this file known already? */
export const factsKnown = (path: string): boolean => facts.has(path);

export interface Running extends ProcInfo { /** the titles of its windows on the screen */ titles: string[] }

/** Every process, with whether it has a window. `withFacts`: also who made it — a first time costs a second or
 *  more for many files; afterwards nothing. Without, only what is remembered is filled in. */
export async function listProcesses(withFacts = true): Promise<Running[]> {
  const win = await load();
  const titles = new Map<number, string[]>();
  for (const w of win.windows()) {
    const its = titles.get(w.pid);
    if (its) its.push(w.title);
    else titles.set(w.pid, [w.title]);
  }
  const procs = win.snapshot().map((p) => ({ ...p, image: win.imageOf(p.pid) }));
  const images = procs.map((p) => p.image).filter((i): i is string => i !== null);
  const known = withFacts ? await fileFacts(images) : new Map(images.map((i) => [i, facts.get(i)?.facts ?? {}]));
  return procs.map((p) => ({ ...p, ...(p.image ? known.get(p.image) : {}), hasWindow: titles.has(p.pid), titles: titles.get(p.pid) ?? [] }));
}

/** Loads Windows' libraries. After this, `imageOf` can be asked without waiting. */
export async function prepareProcesses(): Promise<void> {
  await load();
}

/** The full path of a running process's program; null if it has gone, or can't be looked at. */
export function imageOf(pid: number): string | null {
  if (!api) throw new Error('prepareProcesses() first');
  return api.imageOf(pid);
}

/** The process whose window is in front; 0 if none. */
export async function foregroundPid(): Promise<number> {
  return (await load()).foregroundPid();
}

/** Maximises these processes' windows and brings one of them to the front. */
export async function focus(pids: number[]): Promise<boolean> {
  return (await load()).focus(pids);
}

export async function terminate(pid: number): Promise<boolean> {
  return (await load()).terminate(pid);
}

/** Is this computer being used over Remote Desktop? */
export async function remoteSession(): Promise<boolean> {
  return (await load()).remoteSession();
}

/** The computer's maker, model and BIOS: a virtual machine says so there (F-04). */
export async function machine(): Promise<{ manufacturer: string; model: string; bios: string }> {
  type Row = { Manufacturer: string | null; Model: string | null; Bios: string | null };
  const row = await powershellJson<Row>('$c = Get-CimInstance Win32_ComputerSystem; $b = Get-CimInstance Win32_BIOS; [pscustomobject]@{ Manufacturer = $c.Manufacturer; Model = $c.Model; Bios = "$($b.Manufacturer) $($b.Version) $($b.SMBIOSBIOSVersion)" }');
  return { manufacturer: row?.Manufacturer ?? '', model: row?.Model ?? '', bios: row?.Bios ?? '' };
}
