export interface FileStorage {
  delete(key: string): Promise<void>;

  /** Opens the file for reading piece by piece, or gives null when there is none. */
  open(key: string): Promise<ReadableStream<Uint8Array> | null>;

  put(key: string, content: Uint8Array): Promise<void>;
}
