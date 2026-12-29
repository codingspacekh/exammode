/** Random words and codes, from the platform's own secure source (the same in Node, Electron and a browser). */

/** A word nobody can guess, of `bytes` random bytes, in letters that are safe in an address (base64url). */
export function randomWord(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Four digits, each code as likely as any other: numbers past the last whole 10,000 are drawn again. */
export function randomCode(): string {
  const whole = Math.floor(2 ** 32 / 10_000) * 10_000;
  let n: number;
  do n = crypto.getRandomValues(new Uint32Array(1))[0]!; while (n >= whole);
  return String(n % 10_000).padStart(4, '0');
}
