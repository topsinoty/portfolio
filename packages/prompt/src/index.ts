export interface PromptState {
  readonly cwd: string;
  readonly home: string;
  readonly status: number;
  readonly duration: number;
  readonly columns: number;
  readonly env: Readonly<Record<string, string>>;
  readonly time?: string;
  readonly workspace?: {
    readonly changes: number;
    readonly baseRelease: string;
    readonly backend: string;
  };
}
interface Source {
  readonly path: string;
  readonly text: string;
}
export interface Prompt {
  configure(sources: ReadonlyArray<Source>, report: (message: string) => void): void;
  render(state: PromptState): { left: string; right: string };
}
type Settings = Map<string, string | number | boolean>;

const defaults: Settings = new Map<string, string | number | boolean>([
  ["format", "$directory$changes$status$duration$character"],
  ["right_format", "$release$storage"],
  ["directory.truncation_length", 3],
  ["changes.symbol", "✎"],
  ["duration.min_ms", 2000],
  ["character.success_symbol", "[$](green)"],
  ["character.error_symbol", "[$](red)"],
  ["time.disabled", true],
]);

const modules = [
  "directory",
  "changes",
  "release",
  "profile",
  "storage",
  "status",
  "duration",
  "account",
  "time",
  "character",
];

const colors = new Map([
  ["green", 32],
  ["red", 31],
  ["blue", 34],
  ["yellow", 33],
  ["cyan", 36],
  ["magenta", 35],
  ["bold", 1],
  ["dim", 2],
]);

const escapeCode = "\u{1B}";

function styled(value: string): string {
  const separator = value.indexOf("](");

  if (!value.startsWith("[") || !value.endsWith(")") || separator < 1) {
    return value;
  }

  const code = colors.get(value.slice(separator + 2, -1));

  if (!code) {
    throw new Error("Unrecognized style");
  }

  return `${escapeCode}[${String(code)}m${value.slice(1, separator)}${escapeCode}[0m`;
}

function settingsLine(source: Source, key: string): number {
  const part = key.split(".").at(-1) ?? key;

  return Math.max(
    1,
    source.text.split("\n").findIndex((line) => line.trimStart().startsWith(part)) + 1,
  );
}

function isValid(value: unknown): value is string | number | boolean {
  if (typeof value === "number") {
    return value >= 0 && Number.isSafeInteger(value);
  }

  if (typeof value === "string") {
    return value.length <= 512 && !value.includes(escapeCode);
  }

  return typeof value === "boolean";
}

function set(settings: Settings, file: Source, key: string, value: unknown): void {
  const expected = defaults.get(key);

  if (typeof value === typeof expected && isValid(value)) {
    if (typeof value === "string" && key.startsWith("character.")) {
      styled(value);
    }

    settings.set(key, value);

    return;
  }

  const error = new TypeError(`Invalid setting ${key}`);

  throw Object.assign(error, { line: settingsLine(file, key) });
}

function merge(settings: Settings, file: Source, table: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(table)) {
    if (value && typeof value === "object" && modules.includes(key)) {
      for (const [property, field] of Object.entries(value)) {
        set(settings, file, `${key}.${property}`, field);
      }
    } else {
      set(settings, file, key, value);
    }
  }
}

function directory(state: PromptState, length: number): string {
  const { home, cwd } = state;
  const path = cwd === home || cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
  const parts = path.split("/");

  return length > 0 && parts.length > length ? `…/${parts.slice(-length).join("/")}` : path;
}

function workspaceFacts(
  workspace: PromptState["workspace"],
  settings: Settings,
): Array<[string, string]> {
  const changes = workspace?.changes;

  return [
    ["changes", changes ? String(settings.get("changes.symbol")) + String(changes) : ""],
    ["release", workspace?.baseRelease.slice(0, 8) ?? ""],
    ["storage", workspace?.backend === "memory" ? "memory only" : ""],
  ];
}

function facts(state: PromptState, settings: Settings) {
  const { status, duration, workspace, env } = state;
  const length = Number(settings.get("directory.truncation_length"));
  const profile = env["PROFILE"];
  const symbol = settings.get(status === 0 ? "character.success_symbol" : "character.error_symbol");

  return new Map<string, string>([
    ["directory", directory(state, length)],
    ...workspaceFacts(workspace, settings),
    ["profile", profile && profile !== "recruiter" ? profile : ""],
    ["status", status === 0 ? "" : String(status)],
    [
      "duration",
      duration > Number(settings.get("duration.min_ms")) ? `${(duration / 1000).toFixed(1)}s` : "",
    ],
    ["account", env["ACCOUNT"] ?? ""],
    ["time", settings.get("time.disabled") ? "" : (state.time ?? "")],
    ["character", styled(String(symbol))],
  ]);
}

function format(pattern: string, values: Map<string, string>) {
  let result = "";

  for (const part of pattern.split("$")) {
    const name = modules.find((key) => part.startsWith(key));

    if (name) {
      const value = values.get(name);

      if (value) {
        result += (result && !result.endsWith(" ") ? " " : "") + value;
      }

      result += part.slice(name.length);
    } else {
      result += part;
    }
  }

  return result;
}

export function createPrompt(parse: (source: string) => Record<string, unknown>): Prompt {
  let settings = new Map(defaults);
  let warning = "";

  return {
    configure(sources, report) {
      const next = new Map(defaults);

      for (const file of sources) {
        try {
          merge(next, file, parse(file.text));
        } catch (error) {
          const line = error instanceof Error && "line" in error ? String(error.line) : "1";
          const detail = error instanceof Error ? error.message : "Invalid prompt settings";
          const message = `${file.path}:${line} ${detail}`;

          if (message !== warning) {
            report(message);
            warning = message;
          }

          return;
        }
      }

      settings = next;
      warning = "";
    },
    render(state) {
      const values = facts(state, settings);
      const left = `${format(String(settings.get("format")), values)} `;
      const right = format(String(settings.get("right_format")), values);

      return {
        left,
        right: left.length + right.length < state.columns ? right : "",
      };
    },
  };
}
