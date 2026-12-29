/** What is installed on this computer, told once to each teacher whose exam a student joins on it (F-31a); again, if
 *  it didn't get there. It is read once, when the first exam is found: it is there by the time someone joins. */
import { PROTOCOL_VERSION } from '@contracts/network/messages';
import type { Installed } from '@domain/profiles/inventory';
import type { At, TeacherLaptop } from '../ports/teacher-laptop';

export class InstalledApps {
  private readonly told = new Set<string>();
  private installed?: Promise<Installed | undefined>;

  constructor(private readonly pc: string, private readonly laptop: Pick<TeacherLaptop, 'installed'>, private readonly read?: () => Promise<Installed | undefined>) {}

  prepare(): void {
    this.installed ??= this.read?.().catch(() => undefined);
  }

  /** `token`: the student's who joined there; the laptop hears only those. */
  tell({ host, port }: At, token: string): void {
    const teacher = `${host} ${port}`;
    if (this.told.has(teacher)) return;
    this.told.add(teacher);
    this.prepare();
    void this.installed?.then(async (installed) => {
      if (installed && !(await this.laptop.installed({ host, port }, token, { v: PROTOCOL_VERSION, pc: this.pc, ...installed }))) this.told.delete(teacher);
    });
  }
}
