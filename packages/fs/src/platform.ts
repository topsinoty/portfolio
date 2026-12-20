export const head = "workspace.json";
export interface Store {
  readonly backend: "opfs" | "indexeddb";
  read(key: string): Promise<Uint8Array | undefined>;
  write(key: string, bytes: Uint8Array): Promise<void>;
  close(): void;
}

export interface StoragePlatform {
  now(): number;
  id(): string;
  canLock(): boolean;
  writerLock(): Promise<(() => void) | undefined>;
  selectStore(): Promise<Store | undefined>;
  rememberStore(store: Store): void;
  hasSavedStore(): boolean;
  freeBytes(): Promise<number | undefined>;
  onLeave(close: () => void): () => void;
}
