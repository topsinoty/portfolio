/** @module Interface topsi:shell/shell@1.0.0 **/
export type Call = import('../topsi-core-types.js').Call;
export type Reply = import('../topsi-core-types.js').Reply;
export type Journal = import('../topsi-core-types.js').Journal;
export interface Binding {
  name: string,
  description: string,
  usage: string,
  "package": string,
  path: string,
  flags?: Array<[string, string]>,
  subcommands?: Array<[string, string]>,
  sources: Array<string>,
}
export interface Candidate {
  value: string,
  description: string,
  start: number,
}
export interface CompletionSource {
  command: string,
  source: string,
  description: string,
}
export interface Config {
  cwd: string,
  env: Array<[string, string]>,
  args: Array<string>,
  bindings: Array<Binding>,
  interactive: boolean,
}
export interface Editor {
  line: string,
  cursor: number,
  browse?: number,
  draft: string,
  prompt: string,
}
/**
 * # Variants
 * 
 * ## `"then"`
 * 
 * ## `"and"`
 * 
 * ## `"or"`
 */
export type Operator = "then" | "and" | "or";
/**
 * # Variants
 * 
 * ## `"bare"`
 * 
 * ## `"quoted"`
 * 
 * ## `"variable"`
 */
export type Quoting = "bare" | "quoted" | "variable";
export interface Piece {
  kind: Quoting,
  value: string,
}
export interface Word {
  start: number,
  pieces: Array<Piece>,
}
export interface Statement {
  after: Operator,
  words: Array<Word>,
}
export type Setting = SettingFlag | SettingNumber | SettingText;
export interface SettingFlag {
  tag: 'flag',
  val: boolean,
}
export interface SettingNumber {
  tag: 'number',
  val: bigint,
}
export interface SettingText {
  tag: 'text',
  val: string,
}
export interface Prompt {
  settings: Array<[string, Setting]>,
  warning: string,
}
export interface Settings {
  aliases: Array<[string, Array<Word>]>,
  history: Array<string>,
  completions: Array<CompletionSource>,
  saveHistory: boolean,
}
/**
 * # Variants
 * 
 * ## `"editor"`
 * 
 * ## `"caller"`
 * 
 * ## `"args"`
 */
export type Origin = "editor" | "caller" | "args";
/**
 * # Variants
 * 
 * ## `"begin"`
 * 
 * ## `"statement"`
 * 
 * ## `"end"`
 */
export type Stage = "begin" | "statement" | "end";
export interface Run {
  line: string,
  origin: Origin,
  statements: Array<Statement>,
  index: number,
  stage: Stage,
  started: number,
  aborted: boolean,
  killed: boolean,
}
export interface Complete {
  line: string,
  cursor: number,
  origin: Origin,
}
export type Job = JobIdle | JobLoad | JobPrompt | JobComplete | JobRun;
export interface JobIdle {
  tag: 'idle',
}
export interface JobLoad {
  tag: 'load',
}
export interface JobPrompt {
  tag: 'prompt',
}
export interface JobComplete {
  tag: 'complete',
  val: Complete,
}
export interface JobRun {
  tag: 'run',
  val: Run,
}
export type Key = KeyData | KeyCancel;
export interface KeyData {
  tag: 'data',
  val: string,
}
export interface KeyCancel {
  tag: 'cancel',
}
export interface State {
  cwd: string,
  env: Array<[string, string]>,
  args: Array<string>,
  bindings: Array<Binding>,
  interactive: boolean,
  settings: Settings,
  prompt: Prompt,
  status: number,
  duration: number,
  editor: Editor,
  queue: Array<Key>,
  job: Job,
  journal: Journal,
  exited: boolean,
}
export interface Size {
  columns: number,
  rows: number,
}
export interface Cursor {
  line: string,
  cursor: number,
}
export interface Replied {
  request: number,
  reply: Reply,
}
export interface Failed {
  request: number,
  error: string,
}
export type Message = MessageStart | MessageData | MessageInterrupt | MessageResize | MessageExecute | MessageComplete | MessageSuggest | MessageBind | MessageReplied | MessageFailed;
export interface MessageStart {
  tag: 'start',
}
export interface MessageData {
  tag: 'data',
  val: string,
}
export interface MessageInterrupt {
  tag: 'interrupt',
}
export interface MessageResize {
  tag: 'resize',
  val: Size,
}
export interface MessageExecute {
  tag: 'execute',
  val: string,
}
export interface MessageComplete {
  tag: 'complete',
  val: Cursor,
}
export interface MessageSuggest {
  tag: 'suggest',
  val: string,
}
export interface MessageBind {
  tag: 'bind',
  val: Array<Binding>,
}
export interface MessageReplied {
  tag: 'replied',
  val: Replied,
}
export interface MessageFailed {
  tag: 'failed',
  val: Failed,
}
export interface Request {
  request: number,
  call: Call,
}
export type Effect = EffectCall | EffectStdout | EffectStderr | EffectReady | EffectExit | EffectExecuted | EffectCompleted | EffectSuggested;
export interface EffectCall {
  tag: 'call',
  val: Request,
}
export interface EffectStdout {
  tag: 'stdout',
  val: string,
}
export interface EffectStderr {
  tag: 'stderr',
  val: string,
}
export interface EffectReady {
  tag: 'ready',
}
export interface EffectExit {
  tag: 'exit',
  val: number,
}
export interface EffectExecuted {
  tag: 'executed',
  val: number,
}
export interface EffectCompleted {
  tag: 'completed',
  val: Array<Candidate>,
}
export interface EffectSuggested {
  tag: 'suggested',
  val: string,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:shell/shell@1#instance';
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
