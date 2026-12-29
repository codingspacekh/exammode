/**
 * The exam code has only four digits (F-03): five wrong ones from one computer, and it waits a minute, so the code
 * can't be found by trying them all.
 */
export const WRONG_CODES = 5;
export const WRONG_CODE_WAIT_MS = 60_000;

/** A computer, by its address. (IPv6: by the network, as a computer has many addresses of its own there.) */
const sourceOf = (from: string): string => (from.includes(':') && !from.startsWith('::ffff:') ? from.split(':').slice(0, 4).join(':') : from);

export class WrongCodes {
  private readonly tries = new Map<string, { count: number; until: number }>();

  constructor(private readonly now: () => number) {}

  /** Is this the code? `waiting`: this computer has to wait, and its code isn't even looked at. */
  check(code: string, right: string, from = ''): 'right' | 'wrong' | 'waiting' {
    const at = this.now();
    const source = sourceOf(from);
    const wrong = this.tries.get(source) ?? { count: 0, until: 0 };
    if (at < wrong.until) return 'waiting';
    if (code === right) {
      this.tries.delete(source);
      return 'right';
    }
    const count = wrong.count + 1;
    this.tries.set(source, count >= WRONG_CODES ? { count: 0, until: at + WRONG_CODE_WAIT_MS } : { count, until: 0 });
    return 'wrong';
  }
}
