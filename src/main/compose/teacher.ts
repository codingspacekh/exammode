/**
 * The teacher's side put together (architecture §2.2): the use cases of src/application/teacher with their real
 * adapters, without Electron — the app (shell/teacher.ts), the tests and the simulated classroom all build it here.
 */
import { dirname, join } from 'node:path';
import { givenFilesAt } from '@infrastructure/fs/given-files';
import { handInsAt } from '@infrastructure/fs/hand-ins';
import type { BeaconOptions } from '@infrastructure/network/beacon';
import { LabNetwork } from '@infrastructure/network/classroom-network';
import { Store } from '@infrastructure/persistence/store';
import type { Identity } from '@application/ports/trust';
import type { RunStore } from '@application/ports/teacher-store';
import { Classroom, type ClassroomOptions } from '@application/teacher/classroom';
import { TeacherDesk, type DeskOptions } from '@application/teacher/desk';

export interface DeskSetup extends Omit<DeskOptions, 'licence'> {
  /** the database file */
  db: string;
  /** the Hand-ins folder */
  handIns: string;
  /** where exams' files to give are kept; by default `exam-files` beside the database */
  given?: string;
  port?: number;
  beacon?: BeaconOptions;
  /** how often the run's clock ticks */
  tickMs?: number;
  /** the teacher's licence and key (F-44); none: a development build's teacher */
  identity?: Identity;
}

export function teacherDesk({ db, handIns, given, port, beacon, tickMs, identity, ...options }: DeskSetup): Promise<TeacherDesk> {
  return TeacherDesk.open({
    store: new Store(db),
    handIns: handInsAt(handIns),
    given: givenFilesAt(given ?? join(dirname(db), 'exam-files')),
    network: new LabNetwork({ handIns, port, tickMs, identity, log: options.log }, beacon),
  }, { ...options, licence: identity?.licence });
}

export type RoomSetup = Omit<ClassroomOptions, 'handIns'> & { /** the Hand-ins folder */ handIns: string };
const roomOptions = (setup: RoomSetup): ClassroomOptions => ({ ...setup, handIns: handInsAt(setup.handIns) });

/** A run by itself, without the desk. */
export const createRoom = (store: RunStore, examId: string, setup: RoomSetup & { code?: string }): Promise<Classroom> => Classroom.create(store, examId, { ...roomOptions(setup), code: setup.code });
export const openRoom = (store: RunStore, runId: string, setup: RoomSetup): Promise<Classroom> => Classroom.open(store, runId, roomOptions(setup));
