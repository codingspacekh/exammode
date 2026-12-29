/** The files each exam gives every student (F-33), in a folder per exam. */
import { copyFile, cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { FileMeta } from '@contracts/network/messages';
import type { GivenFiles } from '@application/ports/teacher-files';
import { hashFile } from './files';

export const givenFilesAt = (root: string): GivenFiles => ({
  readable: (path) => stat(path).then((info) => info.isFile(), () => false),
  keep: async (examId, files) => {
    const folder = join(root, examId);
    await mkdir(folder, { recursive: true });
    const kept: FileMeta[] = [];
    for (const f of files) {
      const to = join(folder, f.name);
      if (f.path) await copyFile(f.path, to);
      const info = await stat(to).catch(() => undefined);
      if (!info) return { missing: f.name };
      kept.push({ name: f.name, bytes: info.size, sha256: await hashFile(to) });
    }
    for (const old of await readdir(folder)) if (!files.some((f) => f.name === old)) await rm(join(folder, old), { force: true });
    return { files: kept };
  },
  // (an exam that gives nothing has no folder to copy)
  copy: (from, to) => cp(join(root, from), join(root, to), { recursive: true }).catch(() => undefined),
  remove: (examId) => rm(join(root, examId), { recursive: true, force: true }),
  pathOf: (examId, name) => join(root, examId, name),
});
