import { calls } from "~/boot/display/desk";
import type { Surfaces } from "~/boot/display/surfaces";

export function surfaceCalls(surfaces: () => Surfaces) {
  return {
    "display@1.open": (input: unknown, caller: number) =>
      surfaces().open(caller, calls.open.parse(input).title),
    "display@1.draw": (input: unknown, caller: number) => {
      const { surface, frame } = calls.draw.parse(input);

      surfaces().draw(caller, surface, frame);
    },
    "display@1.title": (input: unknown, caller: number) => {
      const { surface, title } = calls.title.parse(input);

      surfaces().title(caller, surface, title);
    },
    "display@1.close": (input: unknown, caller: number) => {
      surfaces().close(caller, calls.close.parse(input).surface);
    },
    "display-manager@1.subscribe": (_input: unknown, caller: number) => {
      surfaces().subscribe(caller);
    },
    "display-manager@1.arrange": (input: unknown, caller: number) => {
      surfaces().arrange(caller, calls.arrange.parse(input).desk);
    },
    "display-manager@1.grab": (input: unknown, caller: number) => {
      surfaces().grab(caller, calls.grab.parse(input).grabs);
    },
    "display-manager@1.close": (input: unknown, caller: number) => {
      surfaces().dismiss(caller, calls.close.parse(input).surface);
    },
  };
}
