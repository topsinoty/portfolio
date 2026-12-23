export interface Archive {
    url: string;
    size: number;
    sha256: string;
}

export interface CatalogEntry extends Descriptor, Archive {}

export interface Config {}

export interface Definition {
    name: string;
    version: string;
    access: Access;
    description: string;
    exports: string[];
    methods?: Record<string, DefinitionMethod>;
    events?: Record<string, DefinitionEvent>;
}

export interface DefinitionEvent {
    data: string;
}

export interface DefinitionMethod {
    params?: Record<string, string>;
    result?: string;
}

export interface Descriptor {
    id: string;
    version: string;
    format: PackageFormat;
    entry: string;
    provides: string[];
    requires?: string[];
    uses?: string[];
    commands?: string[];
    memory?: string;
    read?: string[];
    write?: string[];
}

export interface Lock {
    version: 1;
    kind: LockKind;
    packages: CatalogEntry[];
}

export interface Packages {
    boot: string[];
    build: string[];
    sources?: Record<string, Source>;
}

export interface Release extends Archive {
    id: string;
    version: string;
}

export interface SourceSpec {
    url: string;
    version?: string;
}

export interface State {}

export type Access = "system" | "open" | "declared" | "ask";

export type Effect = { resolved: { result: string } } | { parsed: { item: Metadata } } | { packageKey: { key: string } } | { linked: { result: string } } | { validated: { valid: boolean } } | { failed: { error: string } } | { modulePlan: { result: string } } | { importsAllowed: { allowed: boolean } } | { sourceAddress: { address: string | undefined } } | { packed: { bytes: Uint8Array } } | { unpacked: { files: [string, Uint8Array][] } };

export type LockKind = "boot" | "build";

export type Message = { resolve: { request: string } } | { parse: { kind: string; value: string } } | { verifyLock: { expected: string; bytes: number[] } } | { packageKey: { id: string; version: string } } | { link: { request: string } } | { validate: { kind: string; value: string } } | { modulePlan: { request: string } } | { checkImports: { declared: string[]; actual: string[] } } | { sourceAddress: { source: Source; pinned: string | undefined } } | { acceptRelease: { id: string; source: Source; record: string } } | { catalog: { release: Release; descriptor: Descriptor } } | { pack: { files: [string, Uint8Array][] } } | { unpack: { bytes: Uint8Array } };

export type Metadata = { descriptor: Descriptor } | { catalogEntry: CatalogEntry } | { release: Release } | { packages: Packages } | { lock: Lock } | { definition: Definition };

export type PackageFormat = "js-module" | "js" | "html" | "wasm" | "component";

export type Source = string | SourceSpec;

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
