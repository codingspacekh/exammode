/**
 * Starting one of the exam's apps (F-11, architecture §2.10): where its program is on this computer, what is made
 * ready first (VS Code's own exam profile: its settings, only the allowed extensions), and how it is started —
 * in the Exam folder, maximised under the bar. What touches the computer is passed in, so the rules are tested
 * anywhere.
 */
import { launchArgs, type Env } from '@domain/profiles/match';
import type { AppProfile } from '@domain/profiles/schema';
import { findExe, type LauncherIo } from '@domain/profiles/find';
import type { AppSettings } from '../ports/lab-computer';

export interface Folders { examFolder: string; /** this app's own settings for the exam, outside the Exam folder */ examProfile: string }

/** The profile's steps before its app starts. `settings`: the app's own settings file for the exam. `copyExtensions`:
 *  only these of the student's VS Code extensions go into the exam's VS Code. */
async function prepare(profile: AppProfile, folders: Folders, env: Env, files: AppSettings): Promise<void> {
  for (const step of profile.prepare) {
    if (step.settings && typeof step.settings === 'object') await files.write(folders.examProfile, step.settings);
    if (Array.isArray(step.copyExtensions)) {
      const allowed = (step.copyExtensions as unknown[]).filter((id) => typeof id === 'string').map((id) => `${id.toLowerCase()}-`);
      await files.copyExtensions(folders.examProfile, env.USERPROFILE ?? env.HOME, (name) => allowed.some((id) => name.toLowerCase().startsWith(id)));
    }
  }
}

/** Starts the app. Answers with what went wrong, if it couldn't be. */
export async function launch(profile: AppProfile, folders: Folders, io: LauncherIo, files: AppSettings): Promise<'notInstalled' | 'failed' | undefined> {
  const exe = await findExe(profile, io);
  if (!exe) return 'notInstalled';
  try {
    await files.make(folders.examProfile);
    await prepare(profile, folders, io.env, files);
    await io.start(exe, launchArgs(profile, folders), folders.examFolder);
    return undefined;
  } catch {
    return 'failed';
  }
}
