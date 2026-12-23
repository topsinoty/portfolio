import type {
  Level,
  LogRecord,
  LogSink,
  Fields,
  Logger,
  LogBuffer,
} from "~/lib/runtime/core/types";
import { answer, core, createCore } from "~/lib/runtime/core/native";

export function createLogger(output: LogSink): Logger {
  function emit(level: Level, fields: Fields) {
    const { message } = core(
      {
        tag: "format-log",
        val: {
          level,
          fields: fields.map(String),
        },
      },
      "log-record",
    ).val;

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
    return answer(instance, { tag: "buffer-lines" }, "lines").val;
  }

  function write({ level, message }: LogRecord) {
    answer(
      instance,
      {
        tag: "buffer-write",
        val: {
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
