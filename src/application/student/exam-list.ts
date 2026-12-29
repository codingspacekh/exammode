/**
 * The exams a lab computer lists on 01 (F-01): the ones announced on the network, and the ones on a computer whose
 * name was typed in. The announcement each came with is kept, signature and all, for coming back later (F-20).
 */
import type { FoundExam } from '@contracts/ipc/student';
import type { Beacon } from '@contracts/network/messages';
import type { ExamsNearby, Found } from '../ports/teacher-laptop';

/** How many announcements are kept: far more than a school has open at once. */
const MAX_HEARD = 50;

const toFound = (f: Found): FoundExam => ({ runId: f.runId, title: f.title, teacher: f.teacher, class: f.class, minutes: f.minutes, host: f.host, port: f.port, ...(f.teacherKey ? { teacherKey: f.teacherKey } : {}) });

export class ExamList {
  private typed: FoundExam[] = [];
  private readonly heard = new Map<string, Beacon>();

  constructor(private readonly nearby?: ExamsNearby) {}

  /** Starts listening. A network that can't be listened on isn't the end: the name can be typed. */
  async start(changed: () => void): Promise<void> {
    this.nearby?.onChange(changed);
    await this.nearby?.start().catch(() => undefined);
  }

  async stop(): Promise<void> {
    await this.nearby?.stop();
  }

  /** The port it listens on. */
  get port(): number | undefined {
    return this.nearby?.port;
  }

  /** What was found on a computer that was asked by its name takes the place of what an earlier name found. */
  typedIn(there: Found[]): void {
    for (const a of there) this.keep(a);
    this.typed = there.map(toFound);
  }

  /** The exam this computer was in, listed again to come back to. */
  comeBackTo(exam: FoundExam): void {
    this.typed = [exam];
  }

  all(): FoundExam[] {
    const announced = this.nearby?.found() ?? [];
    for (const a of announced) this.keep(a);
    const heard = announced.map(toFound);
    return [...heard, ...this.typed.filter((t) => !heard.some((h) => h.runId === t.runId))];
  }

  /** The announcement of a run, as it came. */
  announcement(runId: string): Beacon | undefined {
    return this.heard.get(runId);
  }

  private keep(found: Found): void {
    const announcement: Partial<Found> = { ...found };
    delete announcement.host;
    delete announcement.heardAt;
    delete announcement.teacherKey;
    this.heard.set(found.runId, announcement as Beacon);
    if (this.heard.size > MAX_HEARD) this.heard.delete(this.heard.keys().next().value!);
  }
}
