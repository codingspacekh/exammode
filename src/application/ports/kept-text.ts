/** A text that is kept between two starts of ExamMode. */
export interface KeptText {
  /** nothing: there is none, or it can't be read */
  read(): Promise<string | undefined>;
  write(text: string): Promise<void>;
  remove(): Promise<void>;
}
