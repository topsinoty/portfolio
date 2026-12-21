const LIMIT = 200_000;
const TERMINALS = 20;

export function createTranscripts() {
  const entries = new Map<string, string>();

  return {
    record(key: string, text: string) {
      const combined = `${entries.get(key) ?? ""}${text}`;
      const characters: Array<string> = [];

      for (let index = 0; index < combined.length; index += 1) {
        const codepoint = combined.codePointAt(index) ?? 0;

        characters.push(String.fromCodePoint(codepoint));
        index += codepoint > 65_535 ? 1 : 0;
      }

      entries.delete(key);
      entries.set(key, characters.slice(-LIMIT).join(""));

      while (entries.size > TERMINALS) {
        const oldest = entries.keys().next();

        if (!oldest.done) {
          entries.delete(oldest.value);
        }
      }
    },
    replay(key: string) {
      const text = entries.get(key) ?? "";
      const end = text.lastIndexOf("\n");

      return end === -1 ? "" : text.slice(0, end + 1);
    },
    entries: () => [...entries],
  };
}
