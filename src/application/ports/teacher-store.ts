/**
 * The teacher's data, as the use cases read and write it (architecture §2.11). SQLite in
 * src/infrastructure/persistence. Times are ms on the teacher's clock.
 */
import type { FileMeta } from '@contracts/network/messages';
import type { Website } from '@domain/browser/sites';
import type { ExamApp } from '@domain/profiles/exam-apps';
import type { Installed } from '@domain/profiles/inventory';
import type { Attempt, HandInHow } from '@domain/session/attempt';

export interface NewStudent { name: string; email?: string; number?: number }
export interface KeptStudent { id: string; classId: string; name: string; email: string | null; number: number | null }
export interface NewExam { title: string; teacher: string; classId: string; minutes: number; websites?: Website[]; apps?: ExamApp[] }
export interface KeptExam { id: string; title: string; teacher: string; classId: string; minutes: number; websites: Website[]; apps: ExamApp[]; updatedAt: number }
/** `folder`: the run's folder in Hand-ins, fixed when it is opened. */
export interface KeptRun { id: string; examId: string; code: string; folder: string; openedAt: number; startedAt: number | null; extraMinutes: number; endedAt: number | null }
export interface RunInfo { run: KeptRun; exam: KeptExam; className: string }
export interface LogEntry { studentId?: string; pc?: string; at: number; kind: string; details: Record<string, unknown> }
export interface KeptEvent { id: number; studentId: string | null; pc: string | null; at: number; kind: string; details: Record<string, unknown> }
/** An attempt as it is kept: the rules' attempt, and what the classroom adds to it. */
export interface SavedAttempt { id: number; attempt: Attempt; token?: string; receipt?: string }
export type FileKind = 'backup' | HandInHow;
export interface KeptFileRow extends FileMeta { kind: FileKind }

/** What a run writes as it happens (N-05). */
export interface RunStore {
  exam(examId: string): Promise<KeptExam | undefined>;
  students(classId: string): Promise<KeptStudent[]>;
  examFiles(examId: string): Promise<FileMeta[]>;
  openRun(examId: string, run: { code: string; folder: string; at: number }): Promise<KeptRun>;
  run(runId: string): Promise<RunInfo | undefined>;
  updateRun(runId: string, change: Partial<Pick<KeptRun, 'startedAt' | 'extraMinutes' | 'endedAt'>>): Promise<void>;
  attempts(runId: string): Promise<Map<string, SavedAttempt>>;
  /** writes an attempt as it is now, and answers with its id */
  saveAttempt(runId: string, studentId: string, attempt: Attempt, extra?: { token?: string; receipt?: string }): Promise<number>;
  log(runId: string, entries: LogEntry[]): Promise<void>;
  /** the latest copy of each file: a newer one takes the older one's place */
  saveFiles(attemptId: number, files: FileMeta[], kind: FileKind, at: number): Promise<void>;
  files(attemptId: number): Promise<KeptFileRow[]>;
  /** how many files there are from each student of a run */
  fileCounts(runId: string): Promise<Map<string, number>>;
  /** everything `work` writes is written together, or not at all */
  together<T>(work: () => Promise<T>): Promise<T>;
  /** everything written so far is on the disk for good, even if the power goes */
  flush(): void;
}

/** The kept classes and exams, and what the lab's computers have. */
export interface LibraryStore {
  classes(): Promise<{ id: string; name: string; students: number }[]>;
  students(classId: string): Promise<KeptStudent[]>;
  addClass(name: string, students: NewStudent[]): Promise<{ id: string }>;
  /** answers how many students who were taken off stay, because an exam's records hang on them */
  changeClass(classId: string, name: string, students: NewStudent[]): Promise<number>;
  /** false: an exam uses it */
  deleteClass(classId: string): Promise<boolean>;
  exam(examId: string): Promise<KeptExam | undefined>;
  exams(): Promise<(KeptExam & { className: string; runs: number; files: FileMeta[] })[]>;
  lastExam(): Promise<KeptExam | undefined>;
  addExam(exam: NewExam, at: number): Promise<KeptExam>;
  changeExam(examId: string, exam: NewExam, at: number): Promise<void>;
  /** false: it was run, and its hand-ins hang on it */
  deleteExam(examId: string): Promise<boolean>;
  setExamFiles(examId: string, files: FileMeta[]): Promise<void>;
  /** false: too many computers are known already */
  saveInventory(pc: string, installed: Installed, at: number): Promise<boolean>;
  inventory(): Promise<{ installed: Installed }[]>;
}

export interface TeacherStore extends RunStore, LibraryStore {
  /** runs that were not ended: to open again after the laptop restarted */
  runsNotEnded(): Promise<KeptRun[]>;
  /** a run's events that came after one */
  eventsAfter(runId: string, afterId: number): Promise<KeptEvent[]>;
  /** the files kept from each student of a run, by student */
  runFiles(runId: string): Promise<Map<string, KeptFileRow[]>>;
  close(): void;
}
