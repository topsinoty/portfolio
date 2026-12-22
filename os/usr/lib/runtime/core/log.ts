import type { Level, LogRecord, LogSink, Fields, Logger, LogBuffer } from "~/usr/lib/runtime/core";
import { core, createCore } from "./native.ts";

export function createLogger(output: LogSink): Logger {
  function emit(level: Level, fields: Fields) {
    const result = core({
      level,
      type: "formatLog",
      fields: fields.map(String),
    });

    if (result.type !== "logRecord") {
      throw new Error("CORE_NO_LOG_RECORD");
    }

    output.write({
      message: result.message,
      level,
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
  const instance = createCore({ capacity });

  function lines(): ReadonlyArray<string> {
    const effect = instance.step({ type: "bufferLines" })[0];

    if (effect?.type !== "lines") {
      throw new Error("CORE_NO_LOG_LINES");
    }

    return effect.value;
  }

  function write({ level, message }: LogRecord) {
    const effect = instance.step({
      level,
      message,
      type: "bufferWrite",
    })[0];

    if (effect?.type !== "lines") {
      throw new Error("CORE_NO_LOG_LINES");
    }
  }

  return {
    logger: createLogger({ write }),
    write,
    lines,
  };
}
