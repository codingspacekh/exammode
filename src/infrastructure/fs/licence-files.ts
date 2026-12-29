/**
 * The teacher's own key and licence as files in ExamMode's settings folder (F-44, architecture §2.12):
 * `teacher-key.json` and `teacher.emlicence`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LicenceFiles } from '@application/ports/licence-files';

const text = (path: string): Promise<string | undefined> => readFile(path, 'utf8').catch(() => undefined);

export function licenceFiles(folder: string): LicenceFiles {
  const keyFile = join(folder, 'teacher-key.json');
  const licenceFile = join(folder, 'teacher.emlicence');
  return {
    key: () => text(keyFile),
    keepKey: async (sealed) => {
      await mkdir(folder, { recursive: true });
      await writeFile(keyFile, sealed, { mode: 0o600 });
    },
    licence: () => text(licenceFile),
    keepLicence: (licence) => writeFile(licenceFile, licence),
    read: text,
  };
}
