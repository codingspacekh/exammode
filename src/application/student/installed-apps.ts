/** What is installed on this computer, told once to each teacher's laptop it finds (F-31a); again, if it didn't get
 *  there. It is read once, the first time a laptop is found. */
import { PROTOCOL_VERSION } from '@contracts/network/messages';
import type { Installed } from '@domain/profiles/inventory';
import type { At, TeacherLaptop } from '../ports/teacher-laptop';

export class InstalledApps {
  private readonly told = new Set<string>();
  private installed?: Promise<Installed | undefined>;

  constructor(private readonly pc: string, private readonly laptop: Pick<TeacherLaptop, 'installed'>, private readonly read?: () => Promise<Installed | undefined>) {}

  tell({ host, port }: At): void {
    const teacher = `${host} ${port}`;
    if (!this.read || this.told.has(teacher)) return;
    this.told.add(teacher);
    this.installed ??= this.read().catch(() => undefined);
    void this.installed.then(async (installed) => {
      if (installed && !(await this.laptop.installed({ host, port }, { v: PROTOCOL_VERSION, pc: this.pc, ...installed }))) this.told.delete(teacher);
    });
  }
}
