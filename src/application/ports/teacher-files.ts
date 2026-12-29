/** The teacher's laptop's disk: the students' work in Hand-ins, and the files an exam gives (§2.9, F-16, F-33). */
import type { FileMeta } from '@contracts/network/messages';

/** A file as it arrived: where it was put, and what it really is. */
export interface Received extends FileMeta { path: string }

export interface HandIns {
  /** a folder in Hand-ins */
  folder(...names: string[]): string;
  make(folder: string): Promise<void>;
  /** how big `folder/name` is; nothing if it isn't there */
  bytesOf(folder: string, name: string): Promise<number | undefined>;
  /** moves a checked file to `folder/name`. `forGood`: written through to the disk first */
  place(file: Received, folder: string, name: string, forGood: boolean): Promise<void>;
  /** moves `folder/name` to `folder/aside/name`: kept, but out of the way */
  setAside(folder: string, name: string, aside: string): Promise<void>;
}

/** A file of the form: just chosen (`path`), or kept with the exam already. */
export interface ToGive { name: string; path?: string }

/** The files each exam gives every student, kept beside the database. */
export interface GivenFiles {
  readable(path: string): Promise<boolean>;
  /** an exam's files are now these: the chosen ones are copied in, the ones that aren't listed go. `missing`: one
   *  that can't be read */
  keep(examId: string, files: ToGive[]): Promise<{ files: FileMeta[] } | { missing: string }>;
  copy(fromExam: string, toExam: string): Promise<void>;
  remove(examId: string): Promise<void>;
  pathOf(examId: string, name: string): string;
}
