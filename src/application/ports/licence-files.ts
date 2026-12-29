/** Where a teacher's key and licence are kept on their laptop (F-44): ExamMode's settings folder. Each is text, or
 *  nothing when it isn't there or can't be read. */
export interface LicenceFiles {
  key(): Promise<string | undefined>;
  /** written so that only this account reads it */
  keepKey(text: string): Promise<void>;
  licence(): Promise<string | undefined>;
  keepLicence(text: string): Promise<void>;
  /** a file the teacher opened */
  read(path: string): Promise<string | undefined>;
}
