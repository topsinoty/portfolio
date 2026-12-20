import type { Level, LogRecord, LogSink, Fields, Logger, LogBuffer } from "./types.ts";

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
