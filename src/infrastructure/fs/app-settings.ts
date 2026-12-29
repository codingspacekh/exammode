/** An app's own settings for an exam as files (F-11, architecture §2.10): what VS Code's exam profile is made of. */
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AppSettings } from '@application/ports/lab-computer';

export const appSettings: AppSettings = {
  make: async (folder) => void await mkdir(folder, { recursive: true }),
  write: async (folder, settings) => {
    const user = join(folder, 'data', 'User');
    await mkdir(user, { recursive: true });
    await writeFile(join(user, 'settings.json'), JSON.stringify(settings, null, 2));
  },
  copyExtensions: async (folder, home, wanted) => {
    const to = join(folder, 'ext');
    await mkdir(to, { recursive: true });
    if (!home) return;
    const installed = join(home, '.vscode', 'extensions');
    for (const name of await readdir(installed).catch(() => [])) {
      // (one that can't be copied is one the student does without)
      if (wanted(name)) await cp(join(installed, name), join(to, name), { recursive: true, force: false, errorOnExist: false }).catch(() => undefined);
    }
  },
};
