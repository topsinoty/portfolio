export const role = { service: "demo#Shell", version: "1", pin: "sha256:0" };

export function window(key: string) {
  return { key, role, x: -4, y: 8, width: 640, height: 480, minimized: false };
}

export function terminal(windowKey: string) {
  return { windowKey, cwd: "/home", transcript: "$ ls\n", input: "ec" };
}
