import assert from "node:assert/strict";
import { terminal, window } from "./support/desktop.ts";
import { called, contract, ok, refused } from "./support/service.ts";

await contract(
  "display-server",
  "os.display",
  "S12 V02: only a complete frame is presented, in the order supplied",
  async (open) => {
    const display = await open({ ...called("os.displaymanager#DisplayManager"), Show: () => ok() });
    const windows = [window("b"), window("a")];
    const frame = { windows, terminals: [terminal("a")], focused: "b" };
    const incomplete = [
      { windows: [window("a"), window("a")], terminals: [] },
      { windows, terminals: [terminal("c")] },
      { windows, terminals: [terminal("a"), terminal("a")] },
      { windows, terminals: [], focused: "c" },
    ];

    for (const refusedFrame of incomplete) {
      assert.deepEqual(await display.call("Present", refusedFrame), refused("INVALID"));
    }

    assert.deepEqual(display.calls, []);
    assert.deepEqual(await display.call("Present", frame), ok());
    assert.deepEqual(display.calls, [{ operation: "Show", input: frame }]);
  },
);
