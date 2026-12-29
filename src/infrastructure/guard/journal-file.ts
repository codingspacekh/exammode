/**
 * The Guard's journal as a file (architecture §2.4 step 3, D9): an entry is on the disk for good before its change
 * is made — appended, then synced.
 */
import { appendFile, open, readFile, rm, writeFile } from 'node:fs/promises';
import type { Journal } from '@application/ports/guard';

export class JournalFile implements Journal {
  constructor(readonly path: string) {}

  read(): Promise<string> {
    return readFile(this.path, 'utf8').catch(() => '');
  }

  async append(text: string): Promise<void> {
    await appendFile(this.path, text);
    const file = await open(this.path, 'r+');
    try {
      await file.sync();
    } finally {
      await file.close();
    }
  }

  replace(text: string): Promise<void> {
    return writeFile(this.path, text);
  }

  remove(): Promise<void> {
    return rm(this.path, { force: true });
  }
}

/** Is a process running? (Signal 0 asks without sending anything.) */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // no such process; EPERM would mean it is there but not ours to signal
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
