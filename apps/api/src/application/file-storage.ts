export interface FileStorage {
  delete(key: string): Promise<void>;

  get(key: string): Promise<Uint8Array | null>;

  put(key: string, content: Uint8Array): Promise<void>;
}
