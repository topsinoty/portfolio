import type { core } from "@packages/core";

export type Fault = core.Fault;
export type Pulse = core.Pulse;
export type WatchPolicy = core.WatchPolicy;

export type Files = ReadonlyMap<string, Uint8Array>;

type Flat<Value> = Value extends bigint
  ? number
  : Value extends Array<[string, infer Item]>
    ? Readonly<Record<string, Item>>
    : Value;

export type Plain<T> = { readonly [Key in keyof T]: Flat<T[Key]> };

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

export interface Monitor {
  ping(): Promise<Pulse>;
  fail(reason: Fault): void;
  schedule(callback: Cancel, delay: number): Cancel;
}
