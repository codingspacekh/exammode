/**
 * A student's files on the teacher's laptop (F-16, F-22): what arrived is checked against what was announced, then
 * put in the student's folder and written down.
 */
import type { FileMeta, Upload } from '@contracts/network/messages';
import { isSafeName } from '@domain/files/names';
import type { HandIns, Received } from '../ports/teacher-files';
import type { FileKind, KeptFileRow, RunStore } from '../ports/teacher-store';

/** What the teacher's laptop keeps from one student, at most: nobody fills its disk. */
export const MAX_BYTES_PER_STUDENT = 2 * 1024 * 1024 * 1024;
/** In a student's folder: backups of files that weren't in the hand-in. */
export const EARLIER = 'Earlier backups';
/** How many files are looked at on the disk at once. */
const LOOKS_AT_ONCE = 64;

export class StudentFiles {
  constructor(private readonly store: Pick<RunStore, 'files' | 'saveFiles'>, private readonly handIns: HandIns, private readonly maxBytes = MAX_BYTES_PER_STUDENT) {}

  /** Are these exactly the files that were announced, and is there room for them? A hand-in lists every file; the
   *  ones this laptop has from a backup, just as they are listed, needn't come again. Answers with what this laptop has of the student's, for `keep`. */
  async check(meta: Upload, received: Received[], attemptId: number | undefined, folder: string): Promise<KeptFileRow[] | 'mismatch' | 'tooMuch'> {
    const names = new Set(meta.files.map((f) => f.name));
    if (names.size !== meta.files.length || !meta.files.every((f) => isSafeName(f.name))) return 'mismatch';
    const arrived = new Map(received.map((f) => [f.name, f]));
    const kept = attemptId === undefined ? [] : await this.store.files(attemptId);
    const have = new Map(meta.kind === 'handIn' ? kept.map((f) => [f.name, f]) : []);
    for (const f of meta.files) {
      const got = arrived.get(f.name) ?? have.get(f.name);
      if (got?.sha256 !== f.sha256 || got.bytes !== f.bytes) return 'mismatch';
    }
    // (as the record says, and still there on the disk)
    const notSent = meta.files.filter((f) => !arrived.has(f.name));
    for (let from = 0; from < notSent.length; from += LOOKS_AT_ONCE) {
      const there = await Promise.all(notSent.slice(from, from + LOOKS_AT_ONCE).map(async (f) => await this.handIns.bytesOf(folder, f.name) === f.bytes));
      if (there.includes(false)) return 'mismatch';
    }
    const bytes = [...kept, ...received].reduce((sum, f) => sum + f.bytes, 0);
    return bytes > this.maxBytes ? 'tooMuch' : kept;
  }

  /** Puts the files in the student's folder and writes them down. `kept`: what was there. Answers how many this
   *  laptop has now. */
  async keep(files: FileMeta[], kept: KeptFileRow[], received: Received[], attemptId: number, folder: string, kind: FileKind, at: number): Promise<number> {
    const listed = new Set(files.map((f) => f.name));
    const handIn = kind !== 'backup';
    for (const f of received) if (listed.has(f.name)) await this.handIns.place(f, folder, f.name, handIn);
    if (handIn) {
      // backups of files that aren't in the hand-in (deleted since, or put back as they were given) are kept apart
      for (const old of kept) if (!listed.has(old.name)) await this.handIns.setAside(folder, old.name, EARLIER);
    }
    await this.store.saveFiles(attemptId, files, kind, at);
    return handIn ? files.length : files.length + kept.filter((f) => !listed.has(f.name)).length;
  }
}
