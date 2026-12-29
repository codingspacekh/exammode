/**
 * A folder only the system and administrators can touch (architecture §2.4): the Guard's journal says what to put
 * back, as the system — a student who could write it could have the system write anything. ProgramData lets every
 * user make files and folders by default, so the Guard's folder is closed when it is made; and one that somebody
 * else made there first — or a link to somewhere else, or a journal of theirs in it — isn't believed: it is moved
 * aside, and the Guard makes its own.
 */
import { lstat, mkdir, readdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { run } from './run';

/** The system, and the administrators (by their well-known SIDs: the names are in Windows' own language). */
const OURS = ['S-1-5-18', 'S-1-5-32-544'];

/** Takes away what the folder inherits and gives it to the system and the administrators alone. */
export async function onlySystem(folder: string): Promise<boolean> {
  const done = await run('icacls.exe', [folder, '/inheritance:r', '/grant:r', ...OURS.map((sid) => `*${sid}:(OI)(CI)F`)]);
  return done.ok;
}

/** Whose is this file or folder? Its owner's SID; nothing if Windows doesn't say. */
export async function ownerOf(path: string): Promise<string | undefined> {
  const koffi = (await import('koffi')).default;
  const advapi32 = koffi.load('advapi32.dll');
  const GetNamedSecurityInfoW = advapi32.func('uint32 __stdcall GetNamedSecurityInfoW(str16 name, int type, uint32 what, _Out_ void **owner, void *group, void *dacl, void *sacl, _Out_ void **descriptor)');
  const ConvertSidToStringSidW = advapi32.func('bool __stdcall ConvertSidToStringSidW(void *sid, _Out_ void **text)');
  const LocalFree = koffi.load('kernel32.dll').func('void * __stdcall LocalFree(void *memory)');
  const SE_FILE_OBJECT = 1;
  const OWNER_SECURITY_INFORMATION = 1;
  const owner: unknown[] = [null];
  const descriptor: unknown[] = [null];
  if (GetNamedSecurityInfoW(path, SE_FILE_OBJECT, OWNER_SECURITY_INFORMATION, owner, null, null, null, descriptor) !== 0) return undefined;
  const text: unknown[] = [null];
  try {
    return ConvertSidToStringSidW(owner[0], text) ? koffi.decode(text[0], 'char16', -1) as string : undefined;
  } finally {
    if (text[0]) LocalFree(text[0]);
    LocalFree(descriptor[0]);
  }
}

/** Is it a real file or folder (not a link to another place) of the system's or an administrator's? */
async function isOurs(path: string, kind: 'folder' | 'file'): Promise<boolean> {
  const info = await lstat(path);
  return (kind === 'folder' ? info.isDirectory() : info.isFile()) && OURS.includes(await ownerOf(path) ?? '');
}

/** Makes the folder, or takes the one that is there if it is ours, and closes it to everyone else. Answers with what
 *  was moved aside, as it is called now — kept for an administrator to look at — and whether the folder is closed. */
export async function systemFolder(folder: string): Promise<{ closed: boolean; aside: string[] }> {
  const aside: string[] = [];
  const moveAside = async (path: string): Promise<void> => {
    const to = `${path}.not-ours-${Date.now()}-${aside.length}`;
    await rename(path, to);
    aside.push(to);
  };
  await mkdir(dirname(folder), { recursive: true });
  // (somebody could make it again at that very moment: a few tries)
  for (let attempt = 0; ; attempt++) {
    const made = await mkdir(folder).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
      return false;
    });
    if (made || await isOurs(folder, 'folder')) break;
    if (attempt === 5) throw new Error(`${folder} belongs to another account, and can't be moved aside`);
    await moveAside(folder);
  }
  // closed first, then looked into: nobody can put anything there any more
  const closed = await onlySystem(folder);
  for (const name of await readdir(folder)) {
    const path = join(folder, name);
    if (!name.includes('.not-ours-') && !(await isOurs(path, 'file'))) await moveAside(path);
  }
  return { closed, aside };
}
