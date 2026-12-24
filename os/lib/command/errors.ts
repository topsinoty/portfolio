import { messageOf } from "~/lib/runtime/core";

export class UsageError extends Error {}

type Subject = Readonly<{
  home: string;
  name: string;
  usage: string;
  args: ReadonlyArray<string>;
}>;

const explanations = new Map<string, (target: string, subject: Subject) => string>([
  ["NOT_FOUND", (target) => `${target} does not exist.`],
  [
    "PERMISSION_DENIED",
    (target, { home }) =>
      `${target} cannot be changed here. Your own files live in ${home} and /srv.`,
  ],
  [
    "READ_ONLY",
    (target, { home }) => `${target} is read-only. Your own files live in ${home} and /srv.`,
  ],
  ["IS_DIRECTORY", (target) => `${target} is a folder.`],
  ["NOT_DIRECTORY", (target) => `${target} is a file, not a folder.`],
  ["ALREADY_EXISTS", (target) => `${target} already exists.`],
  ["NOT_EMPTY", (target) => `${target} is not empty. Remove the files inside first.`],
  [
    "INVALID_PATH",
    (target) => `${target} is not a valid path. Use letters, digits, dots and slashes.`,
  ],
  ["ROOT_DIRECTORY", () => "The root folder cannot be removed."],
  ["CONFLICT", () => "Another change landed first. Run the command again."],
  ["REVISION_CONFLICT", () => "Another tab saved first. Run the command again."],
  ["REVISION_LOCKED", () => "Another tab is editing your files. Close it or keep working there."],
  ["UNAVAILABLE", () => "Storage is unavailable. Your changes stay in this tab until it closes."],
  ["CANCELLED", () => "Cancelled."],
  ["BUSY", () => "That is busy right now. Try again in a moment."],
]);

export function describeFailure(error: unknown, subject: Subject) {
  const message = messageOf(error);

  if (error instanceof UsageError) {
    return message.startsWith("Use ")
      ? `${subject.name}: ${message}`
      : `${subject.name}: ${message}. Use ${subject.usage}`;
  }

  const explain = explanations.get(message);
  const target = subject.args.findLast((value) => !value.startsWith("-")) ?? "";

  return explain
    ? `${subject.name}: ${explain(target, subject)}`
    : `${subject.name}: ${message}. Type man ${subject.name} for help.`;
}
