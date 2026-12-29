import { draw, recall } from "os:display/display@0.5.0";

function field(text: string) {
  return { label: "New note", text };
}

const notes = { shown: { title: "Notes", text: "", field: field("") } };

function show() {
  notes.shown = recall() ?? notes.shown;
  draw(notes.shown);
}

function input(entered: boolean, text: string) {
  const { shown } = notes;

  notes.shown = {
    title: shown.title,
    text: entered ? `${shown.text}${text}\n` : shown.text,
    field: field(entered ? "" : text),
  };
  draw(notes.shown);
}

export const application = { show, input, finish: () => undefined };
