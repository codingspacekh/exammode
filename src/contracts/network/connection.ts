/** What binds the teacher's signatures to one connection (F-44, architecture §2.12): both ends work it out. */

/** What a connection's signatures are bound to: the student's own random word, and exactly what was asked with
 *  it — so an answer made for one join can't be handed to another student, or to another computer. */
export function connectionOf(message: object): string | undefined {
  const asking = message as { type?: unknown; nonce?: unknown; runId?: unknown; studentId?: unknown; pc?: unknown; instanceId?: unknown };
  if (typeof asking.nonce !== 'string' || (asking.type !== 'join' && asking.type !== 'resume')) return undefined;
  const parts = asking.type === 'join' ? [asking.runId, asking.studentId, asking.pc, asking.instanceId] : [asking.instanceId];
  return parts.every((p) => typeof p === 'string') ? JSON.stringify([asking.nonce, asking.type, ...parts]) : undefined;
}
