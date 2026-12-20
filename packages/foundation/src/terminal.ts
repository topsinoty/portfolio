export const escapeCode = "\u{1B}";
export const csi = `${escapeCode}[`;
export const rubout = "\u{7F}";
export const backspaceKey = "\b";

export const cursorKeys = {
  up: `${csi}A`,
  down: `${csi}B`,
  right: `${csi}C`,
  left: `${csi}D`,
  home: `${csi}H`,
  end: `${csi}F`,
  forwardDelete: `${csi}3~`,
};

export function controlKey(letter: string): string {
  const code = letter.toLowerCase().codePointAt(0) ?? 0;

  return String.fromCodePoint(code - 96);
}

export function isDigits(value: string): boolean {
  for (const char of value) {
    if (char < "0" || char > "9") {
      return false;
    }
  }

  return true;
}
