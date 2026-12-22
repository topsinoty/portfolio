import type {
  Level,
  LogRecord,
  LogSink,
  Fields,
  Logger,
  LogBuffer,
} from "~/usr/lib/runtime/core/types";
import { core, createCore } from "~/usr/lib/runtime/core/native";
import { ask } from "~/usr/lib/runtime/package";

export function createLogger(output: LogSink): Logger {
  function emit(level: Level, fields: Fields) {
    const { message } = core(
      {
        formatLog: {
          level,
          fields: fields.map(String),
        },
      },
      "logRecord",
    );

    output.write({
      message,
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
    return ask(instance, "bufferLines", "lines").value;
  }

  function write({ level, message }: LogRecord) {
    ask(
      instance,
      {
        bufferWrite: {
          level,
          message,
        },
      },
      "lines",
    );
  }

  return {
    logger: createLogger({ write }),
    write,
    lines,
  };
}
