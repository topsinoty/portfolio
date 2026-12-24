/** @module Interface topsi:window/manager@1.0.0 **/
export interface Rect {
  x: number,
  y: number,
  w: number,
  h: number,
}
export interface Placement {
  x?: number,
  y?: number,
  w?: number,
  h?: number,
}
export interface Area {
  width: number,
  height: number,
}
/**
 * # Variants
 * 
 * ## `"normal"`
 * 
 * ## `"maximized"`
 * 
 * ## `"minimized"`
 */
export type WindowState = "normal" | "maximized" | "minimized";
/**
 * # Variants
 * 
 * ## `"left"`
 * 
 * ## `"right"`
 * 
 * ## `"up"`
 * 
 * ## `"down"`
 */
export type Direction = "left" | "right" | "up" | "down";
/**
 * # Variants
 * 
 * ## `"alt"`
 * 
 * ## `"control"`
 * 
 * ## `"meta"`
 */
export type Modifier = "alt" | "control" | "meta";
export interface WindowInfo {
  id: number,
  pid: number,
  title: string,
  workspace: number,
  rect: Rect,
  state: WindowState,
  z: number,
}
export interface Keys {
  modifier: Modifier,
}
export interface Settings {
  gap: number,
  minWidth: number,
  workspaces: number,
  page: number,
  keys: Keys,
  bind: Array<[string, string]>,
}
export interface Grabs {
  modifier: Modifier,
  keys: Array<string>,
}
export interface Source {
  path: string,
  text: string,
}
export interface Desk {
  windows: Array<WindowInfo>,
  workspace: number,
  workspaces: number,
  page: number,
  minWidth: number,
  grabs: Grabs,
  focused?: number,
}
export interface Config {
  configDir: string,
}
export interface State {
  windows: Array<WindowInfo>,
  configDir: string,
  settings: Settings,
  next: number,
  top: number,
  active: number,
  focused?: number,
  area: Area,
}
export interface Create {
  pid: number,
  title: string,
  workspace?: number,
  rect?: Placement,
}
export interface Move {
  id: number,
  rect: Placement,
}
export interface SetState {
  id: number,
  state: WindowState,
}
export interface SetTitle {
  id: number,
  title: string,
}
export type Message = MessageCreate | MessageFocus | MessageMove | MessageSetState | MessageSetTitle | MessageClose | MessageRemove | MessageSwitchWorkspace | MessageFocusToward | MessageLoad | MessageSettings | MessageKey | MessageResize;
export interface MessageCreate {
  tag: 'create',
  val: Create,
}
export interface MessageFocus {
  tag: 'focus',
  val: number,
}
export interface MessageMove {
  tag: 'move',
  val: Move,
}
export interface MessageSetState {
  tag: 'set-state',
  val: SetState,
}
export interface MessageSetTitle {
  tag: 'set-title',
  val: SetTitle,
}
export interface MessageClose {
  tag: 'close',
  val: number,
}
export interface MessageRemove {
  tag: 'remove',
  val: number,
}
export interface MessageSwitchWorkspace {
  tag: 'switch-workspace',
  val: number,
}
export interface MessageFocusToward {
  tag: 'focus-toward',
  val: Direction,
}
export interface MessageLoad {
  tag: 'load',
}
export interface MessageSettings {
  tag: 'settings',
  val: Array<Source>,
}
export interface MessageKey {
  tag: 'key',
  val: string,
}
export interface MessageResize {
  tag: 'resize',
  val: Area,
}
export interface Run {
  program: string,
  args: Array<string>,
}
export type Effect = EffectOpened | EffectRender | EffectStop | EffectRead | EffectProblems | EffectExec | EffectOpen;
export interface EffectOpened {
  tag: 'opened',
  val: number,
}
export interface EffectRender {
  tag: 'render',
  val: Desk,
}
export interface EffectStop {
  tag: 'stop',
  val: number,
}
export interface EffectRead {
  tag: 'read',
  val: Array<string>,
}
export interface EffectProblems {
  tag: 'problems',
  val: Array<string>,
}
export interface EffectExec {
  tag: 'exec',
  val: Run,
}
export interface EffectOpen {
  tag: 'open',
  val: Run,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:window/manager@1#instance';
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
