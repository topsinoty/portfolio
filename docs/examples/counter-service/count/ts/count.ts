import { add, get, set } from "example:counter/counter@0.1.0";

const usage = "usage: count | count add <number> | count set <number>";

function run(words: Array<string>) {
  const [verb, value] = words;
  const amount = Number(value);

  if (verb === undefined) {
    return { code: 0, text: `count: ${get()}` };
  }

  if (words.length !== 2 || !Number.isInteger(amount)) {
    return { code: 2, text: usage };
  }

  if (verb === "add") {
    return { code: 0, text: `count: ${add(amount)}` };
  }

  if (verb === "set") {
    return { code: 0, text: `count: ${set(amount)}` };
  }

  return { code: 2, text: usage };
}

export const program = { run };
