export type Files = ReadonlyMap<string, Uint8Array>;

export type Fingerprint = Readonly<{
  size: number;
  sha256: string;
}>;

export type Level = "info" | "warn" | "error";

export type LogRecord = Readonly<{
  level: Level;
  message: string;
}>;

export interface LogSink {
  write(record: LogRecord): void;
}

export type Fields = Array<string | number>;

export interface Logger {
  info(...fields: Fields): void;
  warn(...fields: Fields): void;
  error(...fields: Fields): void;
}

export type LogBuffer = LogSink &
  Readonly<{
    logger: Logger;
    lines(): ReadonlyArray<string>;
  }>;

export type Method = (...parameters: Array<never>) => unknown;

export type API<T> = { [K in keyof T]: Method };

export type Link<Remote extends API<Remote>> = Readonly<{
  signal: AbortSignal;
  call<K extends keyof Remote & string>(
    method: K,
    ...parameters: Parameters<Remote[K]>
  ): Promise<Awaited<ReturnType<Remote[K]>>>;
  send<K extends keyof Remote & string>(method: K, ...parameters: Parameters<Remote[K]>): void;
  expose<T extends API<T>>(handlers: T): void;
  close(): void;
}>;

export type Cancel = () => void;

export type WatchPolicy = Readonly<{
  interval: number;
  deadline: number;
  budget: number;
}>;

export type Pulse = Readonly<{
  resident: number;
  heap?: number;
}>;

export type Fault = "hung" | "memory" | "crash";

export interface Monitor {
  ping(): Promise<Pulse>;
  fail(reason: Fault): void;
  schedule(callback: Cancel, delay: number): Cancel;
}

export type Observed<State> = Readonly<{
  state(): State;
  subscribe(listener: () => void): () => void;
}>;

export interface Changes<State> {
  changed(state: State): void;
}
