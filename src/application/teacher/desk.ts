/**
 * The teacher's side of ExamMode without its windows: the store, the server, the beacon and the run that is open,
 * and the one state the teacher's screens show (architecture §2.2): the kept exams and classes, Make an exam (11),
 * the lobby (12), the live view (13) and what is kept after the end (14).
 */
import { QUIET } from '@domain/exam/events';
import { logCsv } from '@domain/exam/log';
import type { Licence } from '@domain/trust/licence';
import type { ExamForm, TeacherState } from '@contracts/ipc/teacher';
import type { ClassroomNetwork } from '../ports/classroom';
import type { GivenFiles, HandIns } from '../ports/teacher-files';
import type { TeacherStore } from '../ports/teacher-store';
import { Classroom, type ClassroomOptions } from './classroom';
import { MAX_MINUTES } from './exam-form';
import { Library } from './library';
import { RunRecord } from './run-record';

/** What the desk reaches the system through. */
export interface DeskPorts { store: TeacherStore; handIns: HandIns; given: GivenFiles; network: ClassroomNetwork }

export interface DeskOptions {
  now?: () => number;
  /** the teacher's licence (F-44); none: a development build's teacher */
  licence?: Licence;
  /** what went wrong, for the log file */
  log?: (where: string, what: string, error?: unknown) => void;
  /** the shortest time between two turns of bringing the screens up to date */
  refreshMs?: number;
  /** opens a website once and answers with the other hosts it loads its files from (§2.6) */
  record?: (start: string) => Promise<string[]>;
}

const FEED = 100;
/** How many of a run's events the screens are given: more than a day's exam has, short of a flood. */
const EVENTS_SHOWN = 3000;
/** The shortest time between two turns of bringing the screens up to date, while changes keep coming. */
const REFRESH_MS = 250;

export class TeacherDesk {
  private room?: Classroom;
  private unwatch?: () => void;
  private current: TeacherState = { screen: 'make', classes: [], exams: [], labApps: { computers: 0, profiles: {}, others: [] }, defaults: { teacher: '' }, students: [], feed: [], events: [], files: {} };
  private readonly listeners = new Set<(state: TeacherState) => void>();
  private refreshing?: Promise<void>;
  private again = false;
  private builtAt = 0;
  private readonly library: Library;
  private record?: RunRecord;
  private closed = false;

  private constructor(private readonly ports: DeskPorts, private readonly options: DeskOptions) {
    this.library = new Library(ports.store, ports.given, { now: options.now ?? Date.now, record: options.record });
  }

  /** Opens the classroom network, and the run that was open when the laptop last stopped (N-05). */
  static async open(ports: DeskPorts, options: DeskOptions = {}): Promise<TeacherDesk> {
    const desk = new TeacherDesk(ports, options);
    ports.network.onInventory(async (report) => {
      const kept = await desk.library.keepInventory(report);
      if (kept) desk.refreshSoon();
      return kept;
    });
    try {
      await ports.network.open();
    } catch (error) {
      ports.store.close();
      throw error;
    }
    const open = (await ports.store.runsNotEnded()).at(-1);
    if (open) desk.watch(await Classroom.open(ports.store, open.id, desk.roomOptions()));
    await desk.refresh();
    return desk;
  }

  private roomOptions(): ClassroomOptions {
    return { handIns: this.ports.handIns, now: this.options.now, given: (examId, name) => this.ports.given.pathOf(examId, name) };
  }

  get port(): number {
    return this.ports.network.port;
  }

  /** The open run's folder in Hand-ins. */
  get folder(): string | undefined {
    return this.room?.view().run.folder;
  }

  state(): TeacherState {
    return this.current;
  }

  onState(listener: (state: TeacherState) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** Saves the form as an exam (F-35). Answers with the exam, or with what is wrong with the form, in words. */
  saveExam(form: ExamForm): Promise<{ id: string } | { error: string }> {
    return this.changing(this.library.saveExam(form));
  }

  /** Saves the form and opens the exam for students. Answers with what is wrong, in words, if anything is. */
  async openExam(form: ExamForm): Promise<string | undefined> {
    if (this.room) return 'An exam is already open.';
    const saved = await this.saveExam(form);
    return 'error' in saved ? saved.error : this.openSaved(saved.id);
  }

  /** Opens a kept exam for students: a new run, with a new code. */
  async openSaved(examId: string): Promise<string | undefined> {
    if (this.room) return 'An exam is already open.';
    if (!(await this.ports.store.exam(examId))) return 'That exam isn\'t kept any more.';
    this.watch(await Classroom.create(this.ports.store, examId, this.roomOptions()));
    this.ports.network.announce();
    this.library.changed();
    await this.refresh();
    return undefined;
  }

  /** A copy of a kept exam, to change for another class or another term. */
  copyExam(examId: string): Promise<void> {
    return this.changing(this.library.copyExam(examId));
  }

  async deleteExam(examId: string): Promise<string | undefined> {
    if (this.room?.exam.id === examId) return 'This exam is open now.';
    return this.changing(this.library.deleteExam(examId));
  }

  /** A class (F-43): a new one, or the one that is changed. The list is as typed, pasted or read from a file. */
  async saveClass(change: { id?: string; name: string; list: string }): Promise<string | undefined> {
    if (change.id && this.room?.exam.classId === change.id && this.room.listing()) return 'This class is in the exam that is open now. Change it afterwards.';
    return this.changing(this.library.saveClass(change));
  }

  deleteClass(classId: string): Promise<string | undefined> {
    return this.changing(this.library.deleteClass(classId));
  }

  /** The screens show what a change of the exams or the classes made of them before it is answered. */
  private async changing<T>(change: Promise<T>): Promise<T> {
    const answer = await change;
    await this.refresh();
    return answer;
  }

  async start(): Promise<void> {
    await this.room?.start();
  }

  async end(): Promise<void> {
    await this.room?.end();
  }

  /** Let back in (F-40): the reason goes in the log. */
  async letBackIn(studentId: string, reason: string): Promise<void> {
    await this.room?.letBackIn(studentId, reason.trim());
  }

  async keepOut(studentId: string, reason: string): Promise<void> {
    await this.room?.keepOut(studentId, reason.trim());
  }

  /** More time, for one student or for everyone (F-41). */
  async addTime(minutes: number, studentId?: string): Promise<void> {
    if (Number.isInteger(minutes) && minutes > 0 && minutes <= MAX_MINUTES) await this.room?.addTime(minutes, studentId);
  }

  /** A student's folder in the open run's hand-ins. */
  folderOf(studentId: string): string | undefined {
    return this.room?.folderOf(studentId);
  }

  /** The open run's log as a spreadsheet (F-42): all of it, however long — the screens have only its newest part. */
  async logCsv(): Promise<string> {
    return logCsv([...(await this.record?.events() ?? [])]);
  }

  /** After the end: the run is put away, and another exam can be opened. */
  async done(): Promise<void> {
    if (!this.room || this.room.view().run.endedAt === undefined) return;
    this.unwatch?.();
    this.ports.network.remove(this.room.id);
    this.room = undefined;
    this.record = undefined;
    this.library.changed();
    await this.refresh();
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.unwatch?.();
    await this.ports.network.close();
    await this.refreshing;
    this.ports.store.close();
  }

  private watch(room: Classroom): void {
    this.room = room;
    this.record = new RunRecord(this.ports.store, room.id, new Map(room.view().students.map((s) => [s.id, s.name])));
    this.ports.network.add(room);
    this.unwatch = room.onChange(() => this.refreshSoon());
  }

  private refreshSoon(): void {
    void this.refresh().catch((error: unknown) => this.options.log?.('desk', 'the screens couldn\'t be brought up to date', error));
  }

  /** Builds the state again and tells the screens. Changes that come while it is being built are one more turn —
   *  after a moment, so a whole lab changing at once is a few turns a second, not hundreds. */
  private refresh(): Promise<void> {
    if (this.refreshing) {
      this.again = true;
      return this.refreshing;
    }
    const every = this.options.refreshMs ?? REFRESH_MS;
    this.refreshing = (async () => {
      for (;;) {
        // not sooner after the last turn than `every`: the first change is shown at once, a stream of them a few
        // times a second
        const wait = this.builtAt + every - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        this.again = false;
        this.builtAt = Date.now();
        this.current = await this.build();
        for (const listener of this.listeners) listener(this.current);
        if (!this.again) break;
      }
    })().finally(() => void (this.refreshing = undefined));
    return this.refreshing;
  }

  private async build(): Promise<TeacherState> {
    const shelf = await this.library.shelf();
    const by = this.options.licence;
    const licence = by ? { name: by.name, school: by.school, id: by.id } : undefined;
    // (the run as it is now: it may be put away while the rest is being read)
    const { room, record } = this;
    if (!room || !record) return { screen: 'make', ...shelf, licence, students: [], feed: [], events: [], files: {} };
    const { run, students } = room.view();
    const all = await record.events();
    const feed = all.filter((e) => !(QUIET as readonly string[]).includes(e.kind)).slice(-FEED).reverse();
    const screen = run.endedAt !== undefined ? 'ended' : run.startedAt === undefined ? 'lobby' : 'live';
    // the files kept from each student (13b, 14): read again only when some were taken since, or the run's state
    // changed (a hand-in marks them)
    const files = await record.files(`${room.uploads} ${students.map((s) => s.state).join()}`);
    // (the screens get the newest events — every one of a school day's exam; the whole log is the exported one)
    return { screen, ...shelf, licence, run, students, feed, events: all.slice(-EVENTS_SHOWN), files };
  }
}
