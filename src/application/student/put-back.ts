/**
 * The computer goes back to how it was (F-21). If it can't — all of it, or yet — it is written in the log, the
 * student is told to tell the teacher, and it is tried again: a lab computer isn't left locked in silence.
 */
import type { Lockdown } from './lockdown';

/** How often, and how long: every 5 s for 10 minutes. */
const RETRY_MS = 5000;
const TRIES = 120;

export interface PutBackOptions {
  retryMs?: number;
  /** this computer is in an exam again: that lock is the new exam's */
  lockedAgain(): boolean;
  /** what couldn't be put back, in words; nothing: it is as it was */
  said(wrong: string | undefined): void;
}

export class PutBack {
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly lockdown: Lockdown | undefined, private readonly options: PutBackOptions) {}

  start(tries = 0): void {
    if (!this.lockdown) return;
    void this.lockdown.unlock().catch((error: unknown) => String(error)).then((wrong) => {
      this.options.said(wrong || undefined);
      if (wrong && tries < TRIES) this.timer = setTimeout(() => !this.options.lockedAgain() && this.start(tries + 1), this.options.retryMs ?? RETRY_MS);
    });
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}
