/**
 * A lab computer's side put together (architecture §2.2): the use cases of src/application/student with their real
 * adapters, without Electron — the app (shell/student.ts), the tests and the simulated classroom all build it here.
 */
import { join } from 'node:path';
import { signatures } from '@infrastructure/crypto/signed';
import { ExamFiles } from '@infrastructure/fs/exam-folder';
import { keptText } from '@infrastructure/fs/kept-text';
import { Discovery } from '@infrastructure/network/discovery';
import { HttpTeacherLaptop, connect } from '@infrastructure/network/teacher-laptop';
import { StudentExam, type ExamOptions } from '@application/student/exam';
import { StudentFlow, type FlowOptions, type FlowPorts } from '@application/student/flow';
import { Session, type SessionOptions } from '@application/student/session';

export interface StudentSetup extends FlowOptions, Pick<FlowPorts, 'lockdown' | 'installed'> {
  /** where Exam folders are made */
  examRoot: string;
  /** the port to listen on for teachers' announcements; false: don't listen */
  discoveryPort?: number | false;
  /** a file that remembers the exam this computer is in (F-20) */
  remember?: string;
}

export function studentFlow({ examRoot, discoveryPort, remember, lockdown, installed, ...options }: StudentSetup): StudentFlow {
  return new StudentFlow({
    connect, signatures, lockdown, installed,
    laptop: new HttpTeacherLaptop(),
    nearby: discoveryPort === false ? undefined : new Discovery({ port: discoveryPort, now: options.now, trust: options.trust }),
    examFolder: (run, student) => new ExamFiles(join(examRoot, run, student)),
    remember: remember === undefined ? undefined : keptText(remember),
  }, options);
}

/** A session over the real network. */
export const studentSession = (options: Omit<SessionOptions, 'connect' | 'signatures'> & Partial<Pick<SessionOptions, 'connect'>>): Session =>
  new Session({ connect, signatures, ...options });

/** A session's exam, with its Exam folder on this computer's disk. `request`: a test can stand in for the network. */
export const studentExam = (session: Session, { folder, request, ...options }: Omit<ExamOptions, 'files' | 'laptop' | 'signatures'> & { folder: string; request?: typeof fetch }): StudentExam =>
  new StudentExam(session, { files: new ExamFiles(folder), laptop: new HttpTeacherLaptop(request), signatures, ...options });
