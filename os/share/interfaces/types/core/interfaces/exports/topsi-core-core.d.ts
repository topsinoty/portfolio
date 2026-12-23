/** @module Interface topsi:core/core@1.0.0 **/
export type Fault = import('../topsi-core-types.js').Fault;
export type WatchPolicy = import('../topsi-core-types.js').WatchPolicy;
export type Pulse = import('../topsi-core-types.js').Pulse;
export interface Config {
  capacity?: number,
}
export interface WatchState {
  id: number,
  policy: WatchPolicy,
  token: number,
  deadline: boolean,
}
export interface State {
  capacity: number,
  lines: Array<string>,
  watchers: Array<WatchState>,
}
export interface Start {
  id: number,
  policy: WatchPolicy,
}
export interface Tick {
  id: number,
  token: number,
}
export interface Pong {
  id: number,
  token: number,
  pulse: Pulse,
}
export type WatchCommand = WatchCommandStart | WatchCommandTimer | WatchCommandPong | WatchCommandCrash | WatchCommandStop;
export interface WatchCommandStart {
  tag: 'start',
  val: Start,
}
export interface WatchCommandTimer {
  tag: 'timer',
  val: Tick,
}
export interface WatchCommandPong {
  tag: 'pong',
  val: Pong,
}
export interface WatchCommandCrash {
  tag: 'crash',
  val: Tick,
}
export interface WatchCommandStop {
  tag: 'stop',
  val: number,
}
export interface Schedule {
  id: number,
  token: number,
  delay: number,
}
export interface Failure {
  id: number,
  reason: Fault,
}
export interface Rejection {
  id: number,
  error: string,
}
export type WatchEffect = WatchEffectPing | WatchEffectSchedule | WatchEffectCancel | WatchEffectFailed | WatchEffectStopped | WatchEffectRejected;
export interface WatchEffectPing {
  tag: 'ping',
  val: Tick,
}
export interface WatchEffectSchedule {
  tag: 'schedule',
  val: Schedule,
}
export interface WatchEffectCancel {
  tag: 'cancel',
  val: Tick,
}
export interface WatchEffectFailed {
  tag: 'failed',
  val: Failure,
}
export interface WatchEffectStopped {
  tag: 'stopped',
  val: number,
}
export interface WatchEffectRejected {
  tag: 'rejected',
  val: Rejection,
}
export interface Normalize {
  input: string,
  cwd?: string,
}
export interface ExpandHome {
  path: string,
  home: string,
}
export interface IsWithin {
  path: string,
  root: string,
}
export interface Pair {
  left: string,
  right: string,
}
export interface FormatLog {
  level: string,
  fields: Array<string>,
}
export interface LogRecord {
  level: string,
  message: string,
}
export interface CheckFingerprint {
  actualHash: string,
  expectedHash: string,
  actualSize: number,
  expectedSize: number,
}
export interface CheckLimit {
  current: number,
  chunk: number,
  maximum: number,
}
export type Message = MessageNormalize | MessageIsFilePath | MessageExpandHome | MessageParentOf | MessageNameOf | MessageIsWithin | MessageComparePaths | MessageCompareNames | MessageCanonicalize | MessageTerminal | MessageControlKey | MessageIsDigits | MessageContentType | MessageFormatLog | MessageBufferWrite | MessageBufferLines | MessageCheckFingerprint | MessageCheckLimit | MessageWatch;
export interface MessageNormalize {
  tag: 'normalize',
  val: Normalize,
}
export interface MessageIsFilePath {
  tag: 'is-file-path',
  val: string,
}
export interface MessageExpandHome {
  tag: 'expand-home',
  val: ExpandHome,
}
export interface MessageParentOf {
  tag: 'parent-of',
  val: string,
}
export interface MessageNameOf {
  tag: 'name-of',
  val: string,
}
export interface MessageIsWithin {
  tag: 'is-within',
  val: IsWithin,
}
export interface MessageComparePaths {
  tag: 'compare-paths',
  val: Pair,
}
export interface MessageCompareNames {
  tag: 'compare-names',
  val: Pair,
}
export interface MessageCanonicalize {
  tag: 'canonicalize',
  val: string,
}
export interface MessageTerminal {
  tag: 'terminal',
}
export interface MessageControlKey {
  tag: 'control-key',
  val: string,
}
export interface MessageIsDigits {
  tag: 'is-digits',
  val: string,
}
export interface MessageContentType {
  tag: 'content-type',
  val: string,
}
export interface MessageFormatLog {
  tag: 'format-log',
  val: FormatLog,
}
export interface MessageBufferWrite {
  tag: 'buffer-write',
  val: LogRecord,
}
export interface MessageBufferLines {
  tag: 'buffer-lines',
}
export interface MessageCheckFingerprint {
  tag: 'check-fingerprint',
  val: CheckFingerprint,
}
export interface MessageCheckLimit {
  tag: 'check-limit',
  val: CheckLimit,
}
export interface MessageWatch {
  tag: 'watch',
  val: WatchCommand,
}
export interface CursorKeys {
  up: string,
  down: string,
  right: string,
  left: string,
  home: string,
  end: string,
  forwardDelete: string,
}
export interface TerminalConstants {
  escapeCode: string,
  csi: string,
  rubout: string,
  backspaceKey: string,
  cursorKeys: CursorKeys,
}
export type Effect = EffectPath | EffectFlag | EffectCompared | EffectCanonicalized | EffectTerminalConstants | EffectLogRecord | EffectLines | EffectSize | EffectFailed | EffectWatch;
export interface EffectPath {
  tag: 'path',
  val: string,
}
export interface EffectFlag {
  tag: 'flag',
  val: boolean,
}
export interface EffectCompared {
  tag: 'compared',
  val: number,
}
export interface EffectCanonicalized {
  tag: 'canonicalized',
  val: string,
}
export interface EffectTerminalConstants {
  tag: 'terminal-constants',
  val: TerminalConstants,
}
export interface EffectLogRecord {
  tag: 'log-record',
  val: LogRecord,
}
export interface EffectLines {
  tag: 'lines',
  val: Array<string>,
}
export interface EffectSize {
  tag: 'size',
  val: number,
}
export interface EffectFailed {
  tag: 'failed',
  val: string,
}
export interface EffectWatch {
  tag: 'watch',
  val: WatchEffect,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:core/core@1#instance';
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
