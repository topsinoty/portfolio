export interface ChangeSet {
    baseRelease: string;
    baseCommit: string;
    files: ReleaseChange[];
}

export interface Collected {
    changes: ReleaseChange[];
    skipped: Skipped[];
}

export interface Config {}

export interface Manifest {
    releaseId: string;
    commit: string;
    sourceDateEpoch: number;
    files: ManifestFile[];
}

export interface ManifestFile {
    path: string;
    size: number;
    sha256: string;
}

export interface ManifestInput {
    releaseId: string;
    commit: string;
    sourceDateEpoch: number;
}

export interface OsEntry {
    path: string;
    size: number;
    sha256: string;
    kind: OriginKind;
    blob?: string;
}

export interface ReleaseOptions {
    profiles: "all" | string[];
    origin: string;
    base: string;
    features: Record<string, boolean>;
    origins?: Record<string, string>;
}

export interface ReleaseParts {
    releaseId: string;
    source: SourceIdentity;
    pages: [string, Uint8Array][];
    os: [string, Uint8Array][];
    installed: [string, Uint8Array][];
    runtime: [string, Uint8Array][];
}

export interface Skipped {
    path: string;
    reason: string;
}

export interface SourceIdentity {
    commit: string;
    sourceDateEpoch: number;
    tracked: Record<string, string>;
    local: Record<string, string>;
}

export interface State {}

export interface Verification {
    ok: boolean;
    missing: string[];
    extra: string[];
    changed: string[];
}

export interface WorkspaceChange {
    type: WorkspaceKind;
    path: string;
    value?: Uint8Array;
}

export type Effect = { files: { files: [string, Uint8Array][] } } | { identity: { value: string } } | { manifest: { value: Manifest } } | { verification: { value: Verification } } | { collected: { value: Collected } } | { patch: { text: string } } | { archive: { bytes: Uint8Array } } | { excluded: { reason: string | undefined } } | { text: { value: boolean } } | { groups: { values: [string, ReleaseChange[]][] } } | { secret: { reason: string | undefined } };

export type Message = { assembleRelease: { parts: ReleaseParts } } | { releaseId: { source: SourceIdentity; locks: [string, Uint8Array][]; node: string; options: ReleaseOptions } } | { createManifest: { files: [string, Uint8Array][]; inputs: ManifestInput } } | { verifyManifest: { files: [string, Uint8Array][]; manifest: Manifest } } | { collectChanges: { changes: WorkspaceChange[] } } | { renderPatch: { changes: ReleaseChange[]; base: Map<string, string | undefined> } } | { zipChanges: { changes: ChangeSet } } | { groupByRepository: { changes: ReleaseChange[] } } | { secretIn: { path: string; text: string } } | { exclusion: { path: string; bytes?: Uint8Array } } | { isText: { bytes: Uint8Array } };

export type OriginKind = "tracked" | "generated" | "installed";

export type Profiles = string | string[];

export type ReleaseChange = { type: "write"; path: string; content: string } | { type: "delete"; path: string };

export type WorkspaceKind = "write" | "remove" | "mkdir";

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: Config);
    static restore(state: State): Instance;
    save(): State;
    step(message: Message): Effect[];
}

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
