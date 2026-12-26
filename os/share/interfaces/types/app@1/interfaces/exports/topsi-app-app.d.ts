/** @module Interface topsi:app/app@1.0.0 **/
export type DirectoryEntry = import('../topsi-core-types.js').DirectoryEntry;
export type FileInfo = import('../topsi-core-types.js').FileInfo;
export interface Init {
  args: Array<string>,
  cwd: string,
  env: Array<[string, string]>,
}
export interface Size {
  columns: number,
  rows: number,
}
export type Value = ValueNone | ValueBytes | ValueEntries | ValueInfo | ValueJson;
export interface ValueNone {
  tag: 'none',
}
export interface ValueBytes {
  tag: 'bytes',
  val: Uint8Array,
}
export interface ValueEntries {
  tag: 'entries',
  val: Array<DirectoryEntry>,
}
export interface ValueInfo {
  tag: 'info',
  val: FileInfo | undefined,
}
export interface ValueJson {
  tag: 'json',
  val: string,
}
export type Outcome = OutcomeValue | OutcomeError;
export interface OutcomeValue {
  tag: 'value',
  val: Value,
}
export interface OutcomeError {
  tag: 'error',
  val: string,
}
export interface Answer {
  id: number,
  outcome: Outcome,
}
export interface Key {
  key: string,
  ctrl: boolean,
  alt: boolean,
  meta: boolean,
  shift: boolean,
}
export interface SurfaceKey {
  surface: number,
  key: Key,
}
export interface SurfaceText {
  surface: number,
  text: string,
}
export interface SurfaceSize {
  surface: number,
  size: Size,
}
export interface SurfaceFocus {
  surface: number,
  focused: boolean,
}
export interface Surface {
  id: number,
  pid: number,
  title: string,
}
export interface Area {
  width: number,
  height: number,
}
export interface Rect {
  x: number,
  y: number,
  w: number,
  h: number,
}
export interface SurfaceRect {
  surface: number,
  rect: Rect,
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
export type SurfaceState = "normal" | "maximized" | "minimized";
export interface SurfaceStateChange {
  surface: number,
  state: SurfaceState,
}
export type Request = RequestMove | RequestFocus | RequestState | RequestClose | RequestWorkspace | RequestAction;
export interface RequestMove {
  tag: 'move',
  val: SurfaceRect,
}
export interface RequestFocus {
  tag: 'focus',
  val: number,
}
export interface RequestState {
  tag: 'state',
  val: SurfaceStateChange,
}
export interface RequestClose {
  tag: 'close',
  val: number,
}
export interface RequestWorkspace {
  tag: 'workspace',
  val: number,
}
export interface RequestAction {
  tag: 'action',
  val: string,
}
export type Input = InputKey | InputPaste | InputResize | InputFocus | InputClose | InputOpened | InputClosed | InputTitled | InputArea | InputGrabbed | InputRequested;
export interface InputKey {
  tag: 'key',
  val: SurfaceKey,
}
export interface InputPaste {
  tag: 'paste',
  val: SurfaceText,
}
export interface InputResize {
  tag: 'resize',
  val: SurfaceSize,
}
export interface InputFocus {
  tag: 'focus',
  val: SurfaceFocus,
}
export interface InputClose {
  tag: 'close',
  val: number,
}
export interface InputOpened {
  tag: 'opened',
  val: Surface,
}
export interface InputClosed {
  tag: 'closed',
  val: number,
}
export interface InputTitled {
  tag: 'titled',
  val: Surface,
}
export interface InputArea {
  tag: 'area',
  val: Area,
}
export interface InputGrabbed {
  tag: 'grabbed',
  val: string,
}
export interface InputRequested {
  tag: 'requested',
  val: Request,
}
export interface ChildOutput {
  pid: number,
  data: string,
}
export interface ServiceCall {
  id: number,
  "interface": string,
  method: string,
  args: string,
}
export type Message = MessageInit | MessageStdin | MessageResize | MessageStop | MessageResult | MessageInput | MessageChild | MessageServe;
export interface MessageInit {
  tag: 'init',
  val: Init,
}
export interface MessageStdin {
  tag: 'stdin',
  val: string,
}
export interface MessageResize {
  tag: 'resize',
  val: Size,
}
export interface MessageStop {
  tag: 'stop',
}
export interface MessageResult {
  tag: 'result',
  val: Answer,
}
export interface MessageInput {
  tag: 'input',
  val: Input,
}
export interface MessageChild {
  tag: 'child',
  val: ChildOutput,
}
export interface MessageServe {
  tag: 'serve',
  val: ServiceCall,
}
/**
 * # Variants
 * 
 * ## `"read"`
 * 
 * ## `"write"`
 * 
 * ## `"list"`
 * 
 * ## `"stat"`
 * 
 * ## `"mkdir"`
 * 
 * ## `"remove"`
 */
export type FileOp = "read" | "write" | "list" | "stat" | "mkdir" | "remove";
export interface FileRequest {
  id: number,
  op: FileOp,
  path: string,
  value?: Uint8Array,
}
export type Effect = EffectWrite | EffectExit | EffectCall | EffectFs | EffectReply;
export interface EffectWrite {
  tag: 'write',
  val: string,
}
export interface EffectExit {
  tag: 'exit',
  val: number,
}
export interface EffectCall {
  tag: 'call',
  val: ServiceCall,
}
export interface EffectFs {
  tag: 'fs',
  val: FileRequest,
}
export interface EffectReply {
  tag: 'reply',
  val: Answer,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:app/app@1#instance';
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static create(): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static restore(state: Uint8Array): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: Message): Array<Effect>;
  save(): Uint8Array;
  [Symbol.dispose](): void;
}
