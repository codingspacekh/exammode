/**
 * What is kept of the open run, for the screens (13, 13b, 14) and the exported log (F-42): its events and the files
 * from each student — each read once, and then only what came since.
 */
import type { FeedItem, KeptFile } from '@contracts/ipc/teacher';
import type { TeacherStore } from '../ports/teacher-store';

export class RunRecord {
  private lastId = 0;
  private readonly log: FeedItem[] = [];
  private mark?: string;
  private kept: Record<string, KeptFile[]> = {};

  /** `names`: the students' names, by id */
  constructor(private readonly store: Pick<TeacherStore, 'eventsAfter' | 'runFiles'>, private readonly runId: string, private readonly names: Map<string, string>) {}

  /** Every event of the run so far. */
  async events(): Promise<readonly FeedItem[]> {
    for (const e of await this.store.eventsAfter(this.runId, this.lastId)) {
      if (e.id <= this.lastId) continue;
      this.log.push({ id: e.id, at: e.at, kind: e.kind, studentId: e.studentId ?? undefined, student: e.studentId ? this.names.get(e.studentId) : undefined, pc: e.pc ?? undefined, details: e.details });
      this.lastId = e.id;
    }
    return this.log;
  }

  /** The files kept from each student, by student; read again only when `mark` is another one. */
  async files(mark: string): Promise<Record<string, KeptFile[]>> {
    if (this.mark !== mark) {
      const files = await this.store.runFiles(this.runId);
      this.kept = Object.fromEntries([...files].map(([studentId, kept]) => [studentId, kept.map(({ name, bytes, kind }) => ({ name, bytes, kind }))]));
      this.mark = mark;
    }
    return this.kept;
  }
}
