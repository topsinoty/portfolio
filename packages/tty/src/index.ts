export interface TtySize {
  readonly columns: number;
  readonly rows: number;
}

export interface TtyStreams {
  readonly columns: number;
  readonly rows: number;
  write(value: string): void;
  read(value: string): void;
}

export interface Tty {
  write(value: string): void;
  input(value: string): void;
  size(): TtySize;
  close(): void;
  closed(): boolean;
}

export function createTty(streams: TtyStreams): Tty {
  let isClosed = false;

  return {
    write(value) {
      if (!isClosed) {
        streams.write(value);
      }
    },
    input(value) {
      if (!isClosed) {
        streams.read(value);
      }
    },
    size: () => ({
      columns: streams.columns,
      rows: streams.rows,
    }),
    close() {
      isClosed = true;
    },
    closed: () => isClosed,
  };
}
