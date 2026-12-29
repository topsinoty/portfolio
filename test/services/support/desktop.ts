export function window(key: string) {
  return { key, application: "demo", x: -4, y: 8, width: 640, height: 480, minimized: false };
}

export function surface(text: string) {
  return { title: "Demo", text, field: { label: "Command line in /home", text: "ec" } };
}
