/**
 * Trust, as the use cases need it (architecture §2.12, F-44): keys, licences and the teacher's signatures. The
 * cryptography is src/infrastructure/crypto.
 */
import type { Beacon, FileMeta } from '@contracts/network/messages';
import type { Licence, LicenceCheck, Trust } from '@domain/trust/licence';

export interface KeyPair { publicKey: string; privateKey: string }

/** A licensed teacher's laptop: its licence and the private half of its key. */
export interface Identity { licence: Licence; privateKey: string }

/** What a teacher's own laptop needs for its key and its licence. */
export interface LicenceKeys {
  newKeyPair(): KeyPair;
  /** the public half of a private key */
  publicOf(privateKey: string): string;
  /** is this a licence the author signed — and, with `forKey`, one for that key? */
  checkLicence(raw: unknown, trust: Trust, forKey?: string): LicenceCheck;
}

/** What a lab computer checks before it believes the teacher's laptop. */
export interface TeacherSignatures {
  /** whose announcement this is: the licensed teacher's key; `null`: a teacher with no licence that a development
   *  build takes; nothing: not an exam to list */
  teacherOf(announcement: Beacon, trust: Trust, from?: string): string | null | undefined;
  /** a message's count, if it is the teacher's, for this connection, and newer than the last one */
  checkMessage(raw: unknown, connection: string, after: number, key: string): number | undefined;
  /** the teacher's laptop has exactly these files of this student */
  checkUpload(sig: unknown, token: string, kind: 'backup' | 'handIn', files: FileMeta[], key: string): boolean;
}
