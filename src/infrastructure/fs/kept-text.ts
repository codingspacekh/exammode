/** A text kept in a file of its own. */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { KeptText } from '@application/ports/kept-text';

export const keptText = (file: string): KeptText => ({
  read: () => readFile(file, 'utf8').catch(() => undefined),
  write: async (text) => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  },
  remove: () => rm(file, { force: true }),
});
