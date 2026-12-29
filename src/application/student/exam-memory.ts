/**
 * The exam this computer is in, for coming back after ExamMode stopped (F-20): with the announcement as it was
 * heard, signature and all — what is kept is checked again, not believed (it is in the lab account's own folder).
 */
import { z } from 'zod';
import { beacon, type Beacon } from '@contracts/network/messages';
import type { FoundExam, Name } from '@contracts/ipc/student';
import { ANYONE, type Trust } from '@domain/trust/licence';
import type { KeptText } from '../ports/kept-text';
import type { TeacherSignatures } from '../ports/trust';

const remembered = z.object({
  exam: z.object({ runId: z.string(), title: z.string(), teacher: z.string(), class: z.string(), minutes: z.number().optional(), host: z.string(), port: z.number(), teacherKey: z.string().optional() }),
  student: z.object({ id: z.string(), name: z.string(), email: z.string().optional() }),
  code: z.string(),
  heard: beacon.optional(),
});
type Remembered = z.infer<typeof remembered>;

export class ExamMemory {
  /** `kept`: none, and nothing is remembered */
  constructor(private readonly kept: KeptText | undefined, private readonly signatures: Pick<TeacherSignatures, 'teacherOf'>, private readonly trust: Trust = ANYONE) {}

  async remember(exam: FoundExam, student: Name, code: string, heard?: Beacon): Promise<void> {
    await this.kept?.write(JSON.stringify({ exam, student, code, ...(heard ? { heard } : {}) } satisfies Remembered)).catch(() => undefined);
  }

  /** The exam to come back to, if it is this run. The teacher's key isn't taken from the file: the announcement kept
   *  with it is checked as a new one would be — the author's licence, the teacher's signature, from that address.
   *  An installed ExamMode comes back only to a licensed teacher's exam. */
  async recall(runId: string): Promise<{ exam: FoundExam; student: Name; code: string } | undefined> {
    const was = this.read(await this.kept?.read());
    if (!was || was.exam.runId !== runId) return undefined;
    const key = was.heard ? this.signatures.teacherOf(was.heard, this.trust, was.exam.host) : undefined;
    if (key === undefined && !this.trust.allowUnsigned) return undefined;
    return { exam: { ...was.exam, teacherKey: key ?? undefined }, student: was.student, code: was.code };
  }

  /** The exam is over for this computer: there is nothing to come back to. */
  forget(): void {
    void this.kept?.remove().catch(() => undefined);
  }

  /** (a text that isn't what it should be is nothing to come back to) */
  private read(text: string | undefined): Remembered | undefined {
    try {
      return text === undefined ? undefined : remembered.safeParse(JSON.parse(text)).data;
    } catch {
      return undefined;
    }
  }
}
