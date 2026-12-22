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
}

export interface ReleaseParts {
    releaseId: string;
    source: SourceIdentity;
    pages: [string, Uint8Array][];
    os: [string, Uint8Array][];
    runtime: [string, Uint8Array][];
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

export type Effect = { files: { files: [string, Uint8Array][] } } | { identity: { value: string } } | { manifest: { value: Manifest } } | { verification: { value: Verification } };

export type Message = { assembleRelease: { parts: ReleaseParts } } | { releaseId: { source: SourceIdentity; locks: [string, Uint8Array][]; node: string; options: ReleaseOptions } } | { createManifest: { files: [string, Uint8Array][]; inputs: ManifestInput } } | { verifyManifest: { files: [string, Uint8Array][]; manifest: Manifest } };

export type OriginKind = "tracked" | "generated";

export type Profiles = string | string[];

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
