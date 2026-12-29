/**
 * The Guard's ports (architecture §2.4): what the Guard's rules (application/guard) need from the computer, and
 * what its channel asks of them. Real Windows and a real file in the service (src/infrastructure); plain data in
 * the tests.
 */
import type { Change, JournalEntry } from '@domain/lockdown/journal';
import type { Answer, Status, Watched } from '@contracts/guard/channel';

/** The parts of a computer the lockdown changes: what a target is now, and making a change. */
export interface System {
  read(target: Pick<Change, 'kind' | 'target'>): Promise<JournalEntry['before']>;
  apply(change: Change): Promise<void>;
}

/** The journal on disk (C:\ProgramData\ExamMode\journal.json): its text, an entry added for good (on the disk
 *  before the call ends), the whole of it written again, or removed. */
export interface Journal {
  read(): Promise<string>;
  append(text: string): Promise<void>;
  replace(text: string): Promise<void>;
  remove(): Promise<void>;
}

/** What the Guard's channel asks of it (its input port). */
export interface GuardService {
  lock(plan: Change[], secret: string): Promise<Answer>;
  unlock(secret: string): Promise<Answer>;
  status(): Promise<Status>;
  watch(watched: Watched, secret: string): Answer;
}
