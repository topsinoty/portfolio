/** @module Interface topsi:os/os@1.0.0 **/
export type Access = import('../topsi-core-types.js').Access;
export type Backend = import('../topsi-core-types.js').Backend;
export type Change = import('../topsi-core-types.js').Change;
export type DirectoryEntry = import('../topsi-core-types.js').DirectoryEntry;
export type Edit = import('../topsi-core-types.js').Edit;
export type FileInfo = import('../topsi-core-types.js').FileInfo;
export type FsStatus = import('../topsi-core-types.js').FsStatus;
export type WatchPolicy = import('../topsi-core-types.js').WatchPolicy;
/**
 * # Variants
 * 
 * ## `"command"`
 * 
 * ## `"session"`
 */
export type ProgramKind = "command" | "session";
export interface Binding {
  name: string,
  description: string,
  usage: string,
  "package": string,
  path: string,
  subcommands?: Array<[string, string]>,
  sources: Array<string>,
}
/**
 * # Variants
 * 
 * ## `"starting"`
 * 
 * ## `"running"`
 * 
 * ## `"stopping"`
 */
export type ProcessState = "starting" | "running" | "stopping";
/**
 * # Variants
 * 
 * ## `"inherit"`
 * 
 * ## `"pipe"`
 */
export type Stdio = "inherit" | "pipe";
/**
 * # Variants
 * 
 * ## `"exit"`
 * 
 * ## `"killed"`
 * 
 * ## `"crash"`
 * 
 * ## `"timeout"`
 * 
 * ## `"hung"`
 * 
 * ## `"memory"`
 * 
 * ## `"shutdown"`
 */
export type Reason = "exit" | "killed" | "crash" | "timeout" | "hung" | "memory" | "shutdown";
/**
 * # Variants
 * 
 * ## `"starting"`
 * 
 * ## `"running"`
 * 
 * ## `"stopping"`
 * 
 * ## `"exited"`
 * 
 * ## `"caps"`
 * 
 * ## `"cwd"`
 * 
 * ## `"mounts"`
 * 
 * ## `"interfaces"`
 * 
 * ## `"log"`
 */
export type EventKind = "starting" | "running" | "stopping" | "exited" | "caps" | "cwd" | "mounts" | "interfaces" | "log";
export interface Exit {
  pid: number,
  reason: Reason,
  code: number,
}
export interface Grants {
  system: boolean,
  canSpawn: boolean,
  canManage: boolean,
  canChdir: boolean,
  read: Array<string>,
  write: Array<string>,
  uses?: Array<string>,
}
export interface Executable {
  name: string,
  "package": string,
  version: string,
  kind: ProgramKind,
  memory?: string,
}
export interface Details {
  pid: number,
  parentPid: number,
  name: string,
  "package": string,
  version: string,
  state: ProcessState,
  args: Array<string>,
  startedAt: number,
  cwd: string,
  timers: number,
  declaredMemory?: string,
  measuredBytes?: number,
}
export interface Start {
  grants: Grants,
  caller: number,
  startedAt: number,
  cwd?: string,
  args: Array<string>,
  stdio: Stdio,
}
export interface Process {
  info: Details,
  handles: Array<string>,
}
export interface Task {
  info: Details,
  grants: Grants,
  caller: number,
  outcome?: Exit,
  stdio: Stdio,
}
export interface Processes {
  active: Array<[number, Task]>,
  waiting: Uint32Array,
  completed: Array<[number, [number, Exit]]>,
  lastPid: number,
}
export interface Provider {
  name: string,
  version: string,
  provider: string,
  access: Access,
  exclusive: boolean,
  device?: string,
}
export interface Service {
  provider: Provider,
  owner: number,
}
/**
 * # Variants
 * 
 * ## `"asking"`
 * 
 * ## `"opening"`
 * 
 * ## `"active"`
 */
export type LeaseStatus = "asking" | "opening" | "active";
export interface Lease {
  name: string,
  pid: number,
  status: LeaseStatus,
}
export interface Services {
  registry: Array<[string, Service]>,
  leases: Array<[number, Lease]>,
  denied: Array<[string, string]>,
  lastId: number,
}
export interface InterfaceState {
  name: string,
  version: string,
  provider: string,
  access: Access,
  pids: Uint32Array,
  device?: string,
}
export interface Device {
  name: string,
  pids: Uint32Array,
}
export interface MountRecord {
  path: string,
  source: string,
  writable: boolean,
}
export interface CustomMount {
  path: string,
  backend: string,
  readOnly: boolean,
}
export interface Target {
  prefix: string,
  path: string,
  generated: boolean,
}
export interface VirtualFile {
  path: string,
  bytes: Uint8Array,
}
export interface SystemEvent {
  sequence: number,
  pid: number,
  kind: EventKind,
  result?: Exit,
}
export interface SystemState {
  sequence: number,
  processes: Array<Process>,
  interfaces: Array<InterfaceState>,
  devices: Array<Device>,
  mounts: Array<MountRecord>,
}
export interface LayoutConfig {
  root: string,
  configDir: string,
  stateDir: string,
  appsDir: string,
  user: string,
}
export interface Layout {
  root: string,
  configDir: string,
  stateDir: string,
  appsDir: string,
  userHome: string,
}
export interface Config {
  layout: LayoutConfig,
  version: string,
  now: number,
}
export interface MachineState {
  processes: Processes,
  layout: Layout,
  mounts: Array<string>,
  services: Services,
  sequence: number,
  programs: Array<string>,
}
export interface Spawn {
  executable: Executable,
  start: Start,
  now: number,
}
export interface WatchSource {
  source: string,
  name: string,
}
export interface Event {
  kind: EventKind,
  pid: number,
  result?: Exit,
}
export interface Kill {
  caller: number,
  pid: number,
}
export interface Stop {
  pid: number,
  reason: Reason,
  code?: number,
}
export interface Wait {
  caller: number,
  pid?: number,
}
export interface Pipe {
  caller: number,
  pid: number,
}
export interface Timers {
  pid: number,
  count: number,
}
export interface Measure {
  pid: number,
  bytes: number,
}
export interface Locate {
  pid: number,
  path: string,
}
export interface Chdir {
  pid: number,
  path: string,
  info?: FileInfo,
}
export interface Visible {
  pid: number,
  path: string,
}
export interface Resolve {
  pid: number,
  path: string,
  write: boolean,
}
export interface Provide {
  provider: Provider,
  owner: number,
}
export interface Reserve {
  pid: number,
  name: string,
  reason: string,
  focused: boolean,
  activated: boolean,
}
export interface Confirm {
  id: number,
  allowed: boolean,
  focused: boolean,
}
export interface Stat {
  path: string,
  info?: FileInfo,
}
export interface Entries {
  path: string,
  entries: Array<DirectoryEntry>,
}
export interface Snapshot {
  rootBackend: string,
  rootReadOnly: boolean,
  custom: Array<CustomMount>,
}
export interface ResolveEdits {
  pid: number,
  edits: Array<Edit>,
}
export type Message = MessageAvailable | MessageLayout | MessageJournal | MessageSpawn | MessagePs | MessageReady | MessageTimeout | MessageWatchPolicy | MessageEvent | MessageSequence | MessageKill | MessageStop | MessageWait | MessagePipe | MessageComplete | MessageForget | MessageTimers | MessageMeasure | MessageCwd | MessageLocate | MessageChdir | MessageRegister | MessageUnregister | MessageGenerated | MessageMount | MessageVisible | MessageResolve | MessageProvide | MessageWithdraw | MessageRelease | MessageReserve | MessageDeny | MessageConfirm | MessageActivate | MessageValid | MessageClose | MessageStat | MessageList | MessageVirtualFiles | MessageSnapshot | MessageResolveEdits;
export interface MessageAvailable {
  tag: 'available',
}
export interface MessageLayout {
  tag: 'layout',
}
export interface MessageJournal {
  tag: 'journal',
  val: string,
}
export interface MessageSpawn {
  tag: 'spawn',
  val: Spawn,
}
export interface MessagePs {
  tag: 'ps',
}
export interface MessageReady {
  tag: 'ready',
  val: number,
}
export interface MessageTimeout {
  tag: 'timeout',
  val: number,
}
export interface MessageWatchPolicy {
  tag: 'watch-policy',
  val: WatchSource,
}
export interface MessageEvent {
  tag: 'event',
  val: Event,
}
export interface MessageSequence {
  tag: 'sequence',
}
export interface MessageKill {
  tag: 'kill',
  val: Kill,
}
export interface MessageStop {
  tag: 'stop',
  val: Stop,
}
export interface MessageWait {
  tag: 'wait',
  val: Wait,
}
export interface MessagePipe {
  tag: 'pipe',
  val: Pipe,
}
export interface MessageComplete {
  tag: 'complete',
  val: number,
}
export interface MessageForget {
  tag: 'forget',
  val: number,
}
export interface MessageTimers {
  tag: 'timers',
  val: Timers,
}
export interface MessageMeasure {
  tag: 'measure',
  val: Measure,
}
export interface MessageCwd {
  tag: 'cwd',
  val: number,
}
export interface MessageLocate {
  tag: 'locate',
  val: Locate,
}
export interface MessageChdir {
  tag: 'chdir',
  val: Chdir,
}
export interface MessageRegister {
  tag: 'register',
  val: string,
}
export interface MessageUnregister {
  tag: 'unregister',
  val: string,
}
export interface MessageGenerated {
  tag: 'generated',
}
export interface MessageMount {
  tag: 'mount',
  val: string,
}
export interface MessageVisible {
  tag: 'visible',
  val: Visible,
}
export interface MessageResolve {
  tag: 'resolve',
  val: Resolve,
}
export interface MessageProvide {
  tag: 'provide',
  val: Provide,
}
export interface MessageWithdraw {
  tag: 'withdraw',
  val: string,
}
export interface MessageRelease {
  tag: 'release',
  val: number,
}
export interface MessageReserve {
  tag: 'reserve',
  val: Reserve,
}
export interface MessageDeny {
  tag: 'deny',
  val: number,
}
export interface MessageConfirm {
  tag: 'confirm',
  val: Confirm,
}
export interface MessageActivate {
  tag: 'activate',
  val: number,
}
export interface MessageValid {
  tag: 'valid',
  val: number,
}
export interface MessageClose {
  tag: 'close',
  val: number,
}
export interface MessageStat {
  tag: 'stat',
  val: Stat,
}
export interface MessageList {
  tag: 'list',
  val: Entries,
}
export interface MessageVirtualFiles {
  tag: 'virtual-files',
}
export interface MessageSnapshot {
  tag: 'snapshot',
  val: Snapshot,
}
export interface MessageResolveEdits {
  tag: 'resolve-edits',
  val: ResolveEdits,
}
export interface Stopped {
  outcome: Exit,
  children?: Uint32Array,
}
export interface Revoked {
  names: Array<string>,
  handles: Uint32Array,
}
export interface Reserved {
  id: number,
  reason: string,
  ask: boolean,
}
export interface VirtualFiles {
  files: Array<VirtualFile>,
  directories: Array<string>,
}
export interface ResolvedEdits {
  prefix: string,
  edits: Array<Edit>,
}
export type Effect = EffectAvailable | EffectLayout | EffectJournaled | EffectSpawned | EffectProcesses | EffectReady | EffectTimedOut | EffectWatchPolicy | EffectEvent | EffectSequence | EffectKilled | EffectStopped | EffectWaited | EffectPiped | EffectCompleted | EffectForgotten | EffectTimers | EffectMeasured | EffectCwd | EffectLocated | EffectChangedDirectory | EffectRegistered | EffectUnregistered | EffectGenerated | EffectMounted | EffectVisible | EffectResolved | EffectProvided | EffectRevoked | EffectReserved | EffectDenied | EffectConfirmed | EffectActivated | EffectValid | EffectClosed | EffectInfo | EffectEntries | EffectVirtualFiles | EffectSnapshot | EffectResolvedEdits;
export interface EffectAvailable {
  tag: 'available',
}
export interface EffectLayout {
  tag: 'layout',
  val: Layout,
}
export interface EffectJournaled {
  tag: 'journaled',
  val: number,
}
export interface EffectSpawned {
  tag: 'spawned',
  val: Details,
}
export interface EffectProcesses {
  tag: 'processes',
  val: Array<Process>,
}
export interface EffectReady {
  tag: 'ready',
  val: boolean,
}
export interface EffectTimedOut {
  tag: 'timed-out',
  val: boolean,
}
export interface EffectWatchPolicy {
  tag: 'watch-policy',
  val: WatchPolicy,
}
export interface EffectEvent {
  tag: 'event',
  val: SystemEvent,
}
export interface EffectSequence {
  tag: 'sequence',
  val: number,
}
export interface EffectKilled {
  tag: 'killed',
}
export interface EffectStopped {
  tag: 'stopped',
  val: Stopped,
}
export interface EffectWaited {
  tag: 'waited',
  val: Exit | undefined,
}
export interface EffectPiped {
  tag: 'piped',
  val: boolean,
}
export interface EffectCompleted {
  tag: 'completed',
  val: boolean,
}
export interface EffectForgotten {
  tag: 'forgotten',
}
export interface EffectTimers {
  tag: 'timers',
}
export interface EffectMeasured {
  tag: 'measured',
}
export interface EffectCwd {
  tag: 'cwd',
  val: string,
}
export interface EffectLocated {
  tag: 'located',
  val: string,
}
export interface EffectChangedDirectory {
  tag: 'changed-directory',
}
export interface EffectRegistered {
  tag: 'registered',
}
export interface EffectUnregistered {
  tag: 'unregistered',
}
export interface EffectGenerated {
  tag: 'generated',
  val: Array<string>,
}
export interface EffectMounted {
  tag: 'mounted',
  val: string,
}
export interface EffectVisible {
  tag: 'visible',
  val: boolean,
}
export interface EffectResolved {
  tag: 'resolved',
  val: Target,
}
export interface EffectProvided {
  tag: 'provided',
}
export interface EffectRevoked {
  tag: 'revoked',
  val: Revoked,
}
export interface EffectReserved {
  tag: 'reserved',
  val: Reserved,
}
export interface EffectDenied {
  tag: 'denied',
}
export interface EffectConfirmed {
  tag: 'confirmed',
}
export interface EffectActivated {
  tag: 'activated',
}
export interface EffectValid {
  tag: 'valid',
  val: boolean,
}
export interface EffectClosed {
  tag: 'closed',
}
export interface EffectInfo {
  tag: 'info',
  val: FileInfo | undefined,
}
export interface EffectEntries {
  tag: 'entries',
  val: Array<DirectoryEntry>,
}
export interface EffectVirtualFiles {
  tag: 'virtual-files',
  val: VirtualFiles,
}
export interface EffectSnapshot {
  tag: 'snapshot',
  val: SystemState,
}
export interface EffectResolvedEdits {
  tag: 'resolved-edits',
  val: ResolvedEdits,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:os/os@1#instance';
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
  static restore(state: MachineState): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: Message): Array<Effect>;
  save(): MachineState;
  [Symbol.dispose](): void;
}
