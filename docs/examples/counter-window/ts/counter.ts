import { draw, next, recall, type Surface } from "os:display/display@0.6.0";

const state = { count: 0 };

function surface(note: string): Surface {
  const text = note ? `${state.count}\n${note}` : `${state.count}`;

  return { title: "Counter", text, field: { label: "Add", text: "" } };
}

function show() {
  const last = recall();

  state.count = Number.parseInt(last?.text ?? "0", 10) || 0;
  draw(surface(""));
}

function input(entered: boolean, text: string) {
  const amount = Number(text);

  if (!entered) {
    return;
  }

  if (text.trim() === "" || !Number.isInteger(amount)) {
    draw(surface(`${text} is not a whole number`));
    return;
  }

  state.count += amount;
  draw(surface(""));
}

function run() {
  for (let event = next(); event.tag !== "closed"; event = next()) {
    if (event.tag === "input") {
      input(event.val.entered, event.val.text);
    } else {
      show();
    }
  }

  return { code: 0, text: "" };
}

export const program = { run };
