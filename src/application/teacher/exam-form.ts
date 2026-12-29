/**
 * Make an exam's form (11, F-30–F-35): what the teacher typed, read — or what is wrong with it, in words. Pure: what
 * has to be looked up (a file, a kept class) is the library's.
 */
import type { ExamForm } from '@contracts/ipc/teacher';
import { parseSite } from '@domain/browser/sites';
import { parseRoster } from '@domain/exam/roster';
import { isSafeName } from '@domain/files/names';
import { isProgramPath, type ExamApp } from '@domain/profiles/exam-apps';
import type { ToGive } from '../ports/teacher-files';
import type { NewStudent } from '../ports/teacher-store';

export const MAX_MINUTES = 600;
/** The title, the teacher's and the class's name go out in the announcement, which has to fit in one packet — in
 *  Khmer a letter is three bytes. */
const MAX_TITLE = 100;
const MAX_NAME = 60;

export interface ReadForm { title: string; teacher: string; minutes: number; sites: string[]; apps: ExamApp[]; files: ToGive[] }
export interface ReadClass { name: string; students: NewStudent[] }
type Wrong = { error: string };

export function readForm(form: ExamForm): ReadForm | Wrong {
  const title = form.title.trim();
  const teacher = form.teacher.trim();
  if (teacher === '') return { error: 'Type your name: students see who set the exam.' };
  if (title === '') return { error: 'Give the exam a title.' };
  if (title.length > MAX_TITLE) return { error: `The title is too long: ${MAX_TITLE} letters at most.` };
  if (teacher.length > MAX_NAME) return { error: `Your name is too long: ${MAX_NAME} letters at most.` };
  if (!Number.isInteger(form.minutes) || form.minutes < 1 || form.minutes > MAX_MINUTES) return { error: `The time is between 1 minute and ${MAX_MINUTES / 60} hours.` };
  const sites = form.websites.map((site) => site.trim()).filter((site) => site !== '');
  const unreadable = sites.find((site) => !parseSite(site));
  if (unreadable) return { error: `"${unreadable}" isn't a website address. Type it like docs.python.org/* or school.example/exam-page.` };
  // an app without a profile is given by where its program is on the lab computers
  const apps = (form.apps ?? []).map((app) => ('custom' in app ? { custom: { ...app.custom, image: app.custom.image.trim() } } : app));
  const notProgram = apps.find((app) => 'custom' in app && !isProgramPath(app.custom.image));
  if (notProgram && 'custom' in notProgram) return { error: `"${notProgram.custom.image}" isn't a program's place on a lab computer. Type it like C:\\Program Files\\GIMP 2\\bin\\gimp-2.10.exe.` };
  const files = form.files ?? [];
  const badName = files.find((f) => !isSafeName(f.name) || f.name.includes('/'));
  if (badName) return { error: `"${badName.name}" can't be given: its name has a character that a lab computer can't store.` };
  if (new Set(files.map((f) => f.name.toLowerCase())).size !== files.length) return { error: 'Two of the files to give have the same name.' };
  return { title, teacher, minutes: form.minutes, sites, apps, files };
}

/** A class as typed, pasted or read from a file (F-43). `noStudents`: what to say when its list is empty. */
export function readClass(name: string, list: string, noStudents: string): ReadClass | Wrong {
  const { students } = parseRoster(list);
  if (name.trim() === '') return { error: 'Name the class.' };
  if (name.trim().length > MAX_NAME) return { error: `The class's name is too long: ${MAX_NAME} letters at most.` };
  if (students.length === 0) return { error: noStudents };
  return { name: name.trim(), students };
}
