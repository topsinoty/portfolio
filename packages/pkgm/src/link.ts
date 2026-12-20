import { parse } from 'es-module-lexer/js';

// Only the compiler and trusted boot loader supply the replacement addresses.
export function linkModule(source: string, addresses: ReadonlyMap<string, string>): string {
  const [imports] = parse(source);
  const chunks: string[] = [];
  let position = 0;
  for (const item of imports) {
    if (item.type === 'import-meta') {
      continue;
    }
    if (item.type !== 'static' && item.type !== 'reexport-star') {
      throw new Error('DYNAMIC_DEPENDENCY');
    }
    const address = addresses.get(item.specifier);
    if (!address) {
      throw new Error('UNDECLARED_DEPENDENCY: ' + item.specifier);
    }
    chunks.push(source.slice(position, item.start), address);
    position = item.end;
  }
  chunks.push(source.slice(position));
  return chunks.join('');
}
