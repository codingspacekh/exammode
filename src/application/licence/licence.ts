/**
 * The teacher's own key and licence on their laptop (F-44, architecture §2.12), in ExamMode's settings folder:
 *
 *   teacher-key.json     the key pair made by *I'm a teacher…*; the private half sealed by the system's own
 *                        keychain (the vault), so a copy of the file is no use on another computer or account
 *   teacher.emlicence    the licence the author sent, once it was checked: the author's, and for this key
 *
 * With both, this ExamMode is a teacher's.
 */
import { z } from 'zod';
import { request, requestText, type Licence, type LicenceCheck, type Trust } from '@domain/trust/licence';
import type { TeacherRequestForm } from '@contracts/ipc/student';
import type { LicenceFiles } from '../ports/licence-files';
import type { Identity, KeyPair, LicenceKeys } from '../ports/trust';

/** Seals a secret so only this computer's account can open it. */
export interface Vault { seal(secret: string): string; open(sealed: string): string }
/** No sealing: for tests and development, never an installed ExamMode. */
export const PLAIN: Vault = { seal: (secret) => secret, open: (sealed) => sealed };

const stored = z.object({ publicKey: z.string(), sealed: z.string() });
/** What a teacher says about themselves (F-44): the screens' form. */
export type RequestForm = TeacherRequestForm;
const WRONG: Record<string, string> = {
  name: 'Type your name.', school: 'Type your school\'s name.', email: 'Type your school email address.',
  check: 'Say where it can be checked that you teach there: your school\'s staff page, say.', note: 'The note is too long.',
};

/** A file's JSON; nothing if there is none, or it isn't JSON. */
function parsed(text: string | undefined): unknown {
  try {
    return text === undefined ? undefined : JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export class TeacherLicence {
  constructor(private readonly files: LicenceFiles, private readonly keys: LicenceKeys, private readonly trust: Trust, private readonly vault: Vault = PLAIN) {}

  /** This computer's teacher key, if one was made and can still be opened. */
  private async key(): Promise<KeyPair | undefined> {
    try {
      const { publicKey, sealed } = stored.parse(parsed(await this.files.key()));
      const privateKey = this.vault.open(sealed);
      return this.keys.publicOf(privateKey) === publicKey ? { publicKey, privateKey } : undefined;
    } catch {
      return undefined;
    }
  }

  /** The request to send to the author, as text — or what is missing, in words. The key is made the first time
   *  and kept: asking again sends the same key, so a licence that is on its way still fits. */
  async request(form: RequestForm, about: string): Promise<{ text: string } | { error: string }> {
    let keys = await this.key();
    const draft = request.safeParse({ ...form, note: form.note?.trim() || undefined, key: keys?.publicKey ?? this.keys.newKeyPair().publicKey });
    if (!draft.success) return { error: WRONG[String(draft.error.issues[0]?.path[0])] ?? 'Check what you typed.' };
    if (!keys) {
      keys = this.keys.newKeyPair();
      await this.files.keepKey(JSON.stringify({ publicKey: keys.publicKey, sealed: this.vault.seal(keys.privateKey) }));
    }
    return { text: requestText({ ...draft.data, key: keys.publicKey }, about) };
  }

  /** A licence file the teacher opened: kept if it is the author's and for this computer's key. */
  async load(path: string): Promise<LicenceCheck | { ok: false; why: 'unreadable' | 'noRequest' }> {
    const raw = parsed(await this.files.read(path));
    if (raw === undefined) return { ok: false, why: 'unreadable' };
    const keys = await this.key();
    // (said before "another computer": on a computer that never asked, that is what is wrong)
    const checked = this.keys.checkLicence(raw, this.trust, keys?.publicKey);
    if (!keys && (checked.ok || checked.why === 'otherComputer')) return { ok: false, why: 'noRequest' };
    if (checked.ok) await this.files.keepLicence(JSON.stringify(checked.licence, null, 2));
    return checked;
  }

  /** This laptop's licence and key, when it is a teacher's. */
  async identity(): Promise<Identity | undefined> {
    const keys = await this.key();
    if (!keys) return undefined;
    const checked = this.keys.checkLicence(parsed(await this.files.licence()), this.trust, keys.publicKey);
    return checked.ok ? { licence: checked.licence, privateKey: keys.privateKey } : undefined;
  }
}

/** A licence, in words, for the screens. */
export const licenceLine = (l: Licence): string => `${l.name} · ${l.school} · licence ${l.id}`;
