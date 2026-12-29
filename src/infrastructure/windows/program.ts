/**
 * Does this process run that program? (architecture §2.4.) For ExamMode, which has to know that it is the Guard
 * that answers: the Guard is the system's, and an ordinary account — which the lab's may be (Q12) — may not open the
 * system's processes to look (`imageOf` can't). Windows tells anyone a process's program by its number, though:
 * `NtQuerySystemInformation`, `SystemProcessIdInformation`. It names the disk as a device
 * (`\Device\HarddiskVolume3\Program Files\…`), so the place expected is put in the same words first.
 * (No imports from the project: the test runs this file by itself, as an account that isn't an administrator.)
 */
import { realpathSync } from 'node:fs';

interface Api { nameOf(pid: number): string | undefined; deviceOf(drive: string): string | undefined }
let api: Api | undefined;

async function load(): Promise<Api> {
  if (api) return api;
  const koffi = (await import('koffi')).default;
  const ntdll = koffi.load('ntdll.dll');
  const kernel32 = koffi.load('kernel32.dll');
  // SYSTEM_PROCESS_ID_INFORMATION, with its UNICODE_STRING written out (lengths in bytes)
  const INFORMATION = koffi.struct({ ProcessId: 'uintptr', Length: 'uint16', MaximumLength: 'uint16', Buffer: 'void *' });
  const NtQuerySystemInformation = ntdll.func('int32 __stdcall NtQuerySystemInformation(int kind, _Inout_ void *info, uint32 size, void *needed)');
  const QueryDosDeviceW = kernel32.func('uint32 __stdcall QueryDosDeviceW(str16 drive, _Out_ void *path, uint32 max)');
  const SystemProcessIdInformation = 88;
  const LETTERS = 16_384;
  api = {
    nameOf(pid) {
      const text: unknown = koffi.alloc('uint16', LETTERS);
      try {
        const info = { ProcessId: pid, Length: 0, MaximumLength: LETTERS * 2 - 2, Buffer: text };
        if (NtQuerySystemInformation(SystemProcessIdInformation, koffi.as(info, koffi.pointer(INFORMATION)), koffi.sizeof(INFORMATION), null) !== 0) return undefined;
        const letters = koffi.decode(text, 'uint16', info.Length / 2) as ArrayLike<number>;
        return Buffer.from(Uint16Array.from(letters).buffer).toString('utf16le');
      } finally {
        koffi.free(text);
      }
    },
    deviceOf(drive) {
      const buffer = Buffer.alloc(2048);
      if (QueryDosDeviceW(drive, buffer, 1024) === 0) return undefined;
      return buffer.toString('utf16le').split('\0')[0];
    },
  };
  return api;
}

/** Is the process the program at `path`? False also when Windows doesn't say. */
export async function runsProgram(pid: number, path: string): Promise<boolean> {
  try {
    const windows = await load();
    // (the place itself, whatever links lead to it)
    const real = realpathSync.native(path);
    const device = windows.deviceOf(real.slice(0, 2));
    const name = windows.nameOf(pid);
    return device !== undefined && name !== undefined && name.toLowerCase() === (device + real.slice(2)).toLowerCase();
  } catch {
    return false;
  }
}
