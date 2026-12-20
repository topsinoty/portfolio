export type Level = "info" | "warn" | "error";
export interface LogRecord {
  readonly level: Level;
  readonly message: string;
}
export interface LogSink {
  write(record: LogRecord): void;
}
type Fields = Array<string | number>;
export interface Logger {
  info(...fields: Fields): void;
  warn(...fields: Fields): void;
  error(...fields: Fields): void;
}
export interface LogBuffer extends LogSink {
  readonly logger: Logger;
  lines(): ReadonlyArray<string>;
}

export function createLogger(output: LogSink): Logger {
  function emit(level: Level, fields: Fields) {
    const message = fields.join(" ");

    output.write({
      level,
      message,
    });
  }

  return {
    info: (...fields) => {
      emit("info", fields);
    },
    warn: (...fields) => {
      emit("warn", fields);
    },
    error: (...fields) => {
      emit("error", fields);
    },
  };
}

export function createLogBuffer(capacity = 1000): LogBuffer {
  const messages: Array<string> = [];

  function write({ level, message }: LogRecord) {
    messages.push(`[${level}] ${message}`);

    if (messages.length > capacity) {
      messages.shift();
    }
  }

  return {
    write,
    logger: createLogger({ write }),
    lines: () => [...messages],
  };
}
