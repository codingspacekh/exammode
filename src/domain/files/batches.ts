/** How much goes in one request: a folder of thousands of files goes up in parts (F-16, F-22). */
export const BATCH_FILES = 200;
export const BATCH_BYTES = 64 * 1024 * 1024;

/** The files in parts, each small enough for one request (a file bigger than a part is a part by itself). */
export function batches<T extends { bytes: number }>(files: T[], maxFiles = BATCH_FILES, maxBytes = BATCH_BYTES): T[][] {
  const parts: T[][] = [];
  let bytes = 0;
  for (const file of files) {
    const part = parts.at(-1);
    if (!part || part.length >= maxFiles || bytes + file.bytes > maxBytes) {
      parts.push([file]);
      bytes = file.bytes;
    } else {
      part.push(file);
      bytes += file.bytes;
    }
  }
  return parts;
}
