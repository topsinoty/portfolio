/** @module Interface topsi:tty/tty@1.0.0 **/
export interface Cell {
  char: string,
  style: string,
}
export interface Run {
  text: string,
  style: string,
}
export interface Line {
  index: number,
  before: Array<Run>,
  cursor?: string,
  after: Array<Run>,
}
export interface Frame {
  dropped: number,
  total: number,
  lines: Array<Line>,
}
/**
 * # Variants
 * 
 * ## `"terminal"`
 * 
 * ## `"transcript"`
 */
export type TtyMode = "terminal" | "transcript";
export interface Config {
  kind: TtyMode,
  columns?: number,
  rows?: number,
}
export interface Grid {
  lines: Array<Array<Cell>>,
  columns: number,
  rows: number,
  row: number,
  column: number,
  style: Array<string>,
  styleKey: string,
  dropped: number,
  changed: Uint32Array,
  pending: string,
}
export interface TerminalState {
  grid: Grid,
  drawn: number,
  cursorRow?: number,
}
export interface TranscriptState {
  entries: Array<[string, string]>,
}
export interface State {
  terminal?: TerminalState,
  transcript?: TranscriptState,
}
export interface Size {
  columns: number,
  rows: number,
}
export interface Key {
  key: string,
  ctrl: boolean,
  alt: boolean,
  meta: boolean,
  selection: boolean,
}
export interface Entry {
  key: string,
  text: string,
}
export type Message = MessageWrite | MessageResize | MessageDraw | MessageKey | MessagePaste | MessageRecord | MessageReplay;
export interface MessageWrite {
  tag: 'write',
  val: string,
}
export interface MessageResize {
  tag: 'resize',
  val: Size,
}
export interface MessageDraw {
  tag: 'draw',
}
export interface MessageKey {
  tag: 'key',
  val: Key,
}
export interface MessagePaste {
  tag: 'paste',
  val: string,
}
export interface MessageRecord {
  tag: 'record',
  val: Entry,
}
export interface MessageReplay {
  tag: 'replay',
  val: string,
}
export type Effect = EffectChanged | EffectFrame | EffectInput | EffectInterrupt | EffectReplayed;
export interface EffectChanged {
  tag: 'changed',
  val: string,
}
export interface EffectFrame {
  tag: 'frame',
  val: Frame,
}
export interface EffectInput {
  tag: 'input',
  val: string,
}
export interface EffectInterrupt {
  tag: 'interrupt',
}
export interface EffectReplayed {
  tag: 'replayed',
  val: string,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:tty/tty@1#instance';
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static create(config: Config): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static restore(state: State): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: Message): Array<Effect>;
  save(): State;
  [Symbol.dispose](): void;
}
