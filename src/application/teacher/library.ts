/**
 * The teacher's kept exams and classes (F-35, F-43), and what the lab's computers have installed (F-31a): saved,
 * changed, copied and deleted here, and read once for the screens until something changes.
 */
import type { ExamForm, TeacherState } from '@contracts/ipc/teacher';
import type { Inventory } from '@contracts/network/messages';
import { parseSite, type Website } from '@domain/browser/sites';
import { labApps } from '@domain/profiles/inventory';
import type { GivenFiles } from '../ports/teacher-files';
import type { LibraryStore } from '../ports/teacher-store';
import { readClass, readForm } from './exam-form';

export type Shelf = Pick<TeacherState, 'classes' | 'exams' | 'labApps' | 'defaults'>;

export interface LibraryOptions {
  now: () => number;
  /** opens a website once and answers with the other hosts it loads its files from (§2.6) */
  record?: (start: string) => Promise<string[]>;
}

const gone = (name: string): { error: string } => ({ error: `"${name}" can't be read any more. Take it off the list and add it again.` });

export class Library {
  private read?: Shelf;
  /** counts the changes: what was read while one was made isn't kept */
  private changes = 0;

  constructor(private readonly store: LibraryStore, private readonly given: GivenFiles, private readonly options: LibraryOptions) {}

  /** Saves the form as an exam: a new one, or the one it changes (F-35). Answers with the exam, or with what is
   *  wrong with the form, in words. */
  async saveExam(form: ExamForm): Promise<{ id: string } | { error: string }> {
    const typed = readForm(form);
    if ('error' in typed) return typed;
    // a file just chosen is looked at before anything is saved: one that can't be read any more mustn't leave
    // an exam behind that the form doesn't know it has made (the next Save would make a second one)
    for (const f of typed.files) if (f.path && !(await this.given.readable(f.path))) return gone(f.name);
    let { classId } = form;
    if (!classId) {
      const made = readClass(form.className, form.studentNames, 'Type the students\' names, one on each line.');
      if ('error' in made) return made;
      classId = (await this.store.addClass(made.name, made.students)).id;
    }
    const before = form.id ? await this.store.exam(form.id) : undefined;
    const exam = { title: typed.title, teacher: typed.teacher, classId, minutes: typed.minutes, websites: await this.websites(typed.sites, before?.websites), apps: typed.apps };
    const now = this.options.now();
    const id = before ? before.id : (await this.store.addExam(exam, now)).id;
    if (before) await this.store.changeExam(id, exam, now);
    const kept = await this.given.keep(id, typed.files);
    if ('missing' in kept) return gone(kept.missing);
    await this.store.setExamFiles(id, kept.files);
    this.changed();
    return { id };
  }

  /** A website's other hosts are recorded when it is added; one that is still on the list keeps what was recorded. */
  private async websites(sites: string[], before: Website[] = []): Promise<Website[]> {
    const websites: Website[] = [];
    for (const url of sites) websites.push(before.find((w) => w.url === url) ?? { url, hosts: await (this.options.record?.(parseSite(url)!.start).catch(() => []) ?? []) });
    return websites;
  }

  /** A copy of a kept exam, to change for another class or another term. */
  async copyExam(examId: string): Promise<void> {
    const exam = (await this.store.exams()).find((e) => e.id === examId);
    if (!exam) return;
    const { title, teacher, classId, minutes, websites, apps } = exam;
    const copy = await this.store.addExam({ title: `${title} (copy)`, teacher, classId, minutes, websites, apps }, this.options.now());
    await this.given.copy(exam.id, copy.id);
    await this.store.setExamFiles(copy.id, exam.files.map(({ name, bytes, sha256 }) => ({ name, bytes, sha256 })));
    this.changed();
  }

  async deleteExam(examId: string): Promise<string | undefined> {
    if (!(await this.store.deleteExam(examId))) return 'This exam was run, and its hand-ins and log belong to it: it can\'t be deleted.';
    await this.given.remove(examId);
    this.changed();
    return undefined;
  }

  /** A class: a new one, or the one that is changed. Answers with something to tell the teacher, if there is. */
  async saveClass(change: { id?: string; name: string; list: string }): Promise<string | undefined> {
    const typed = readClass(change.name, change.list, 'Type or paste the students\' names, one on each line.');
    if ('error' in typed) return typed.error;
    const { name, students } = typed;
    if ((await this.store.classes()).some((c) => c.id !== change.id && c.name.toLowerCase() === name.toLowerCase())) return `There is already a class called ${name}.`;
    const kept = change.id ? await this.store.changeClass(change.id, name, students) : (await this.store.addClass(name, students), 0);
    this.changed();
    return kept > 0 ? `Saved. ${kept === 1 ? '1 student who was taken off stays' : `${kept} students who were taken off stay`} on the list: earlier exams have their work.` : undefined;
  }

  async deleteClass(classId: string): Promise<string | undefined> {
    if (!(await this.store.deleteClass(classId))) return 'An exam uses this class. Delete or change the exam first.';
    this.changed();
    return undefined;
  }

  /** What a lab computer says it has installed. False: it wasn't kept. */
  async keepInventory({ pc, profiles, apps }: Inventory): Promise<boolean> {
    const kept = await this.store.saveInventory(pc, { profiles, apps }, this.options.now());
    if (kept) this.changed();
    return kept;
  }

  /** What doesn't change while an exam runs: read once, and again only after one of them was changed. */
  async shelf(): Promise<Shelf> {
    if (this.read) return this.read;
    const { changes } = this;
    const classes = await Promise.all((await this.store.classes()).map(async (c) => ({
      ...c, roster: (await this.store.students(c.id)).map((s) => ({ name: s.name, ...(s.email ? { email: s.email } : {}), ...(s.number !== null ? { number: s.number } : {}) })),
    })));
    const exams = (await this.store.exams()).map((e) => ({
      id: e.id, title: e.title, teacher: e.teacher, classId: e.classId, className: e.className, minutes: e.minutes, websites: e.websites.map((site) => site.url), apps: e.apps,
      files: e.files.map(({ name, bytes }) => ({ name, bytes })), updatedAt: e.updatedAt, runs: e.runs,
    }));
    const last = await this.store.lastExam();
    const made = { classes, exams, labApps: labApps((await this.store.inventory()).map((r) => r.installed)), defaults: { teacher: last?.teacher ?? '', classId: last?.classId } };
    // (changed again while it was being read: this isn't the one to keep)
    if (changes === this.changes) this.read = made;
    return made;
  }

  /** Something here is different now (an exam was run, too): the next look reads it again. */
  changed(): void {
    this.changes++;
    this.read = undefined;
  }
}
