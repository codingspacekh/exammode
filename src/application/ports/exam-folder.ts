/** The Exam folder on a lab computer (architecture §2.9), as the student's exam needs it. */
import type { FileMeta } from '@contracts/network/messages';
import type { FileStat } from '@domain/files/changes';
import type { FetchGiven } from './teacher-laptop';

export interface ExamFolder {
  readonly folder: string;
  /** makes the folder */
  begin(): Promise<void>;
  /** puts the teacher's files in it, each once, and never over one that is there (F-33); how many are still to fetch */
  give(files: FileMeta[], fetchOne: FetchGiven): Promise<number>;
  /** what the student made or changed, and what was given and left alone (09) */
  view(): Promise<{ files: FileStat[]; unchanged: FileStat[] }>;
  /** the files to back up now, and `sent` to call with the ones the teacher has */
  toBackUp(): Promise<{ files: FileMeta[]; sent: (done: FileMeta[]) => void }>;
  /** everything the student made or changed (F-16) */
  toHandIn(): Promise<FileMeta[]>;
  /** the files that are too big to send */
  tooBig(): Promise<FileStat[]>;
  /** the teacher's laptop doesn't have what was thought: everything counts as not backed up */
  forget(): void;
  /** once the teacher has the work (F-21) */
  remove(): Promise<void>;
}
