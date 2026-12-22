export interface AppSelection {
    package: string;
    command: string;
    route: string;
    profiles: string[];
    hidden: boolean;
    name: string;
    description: string;
    storage: string;
    limits: string;
}

export interface CatalogEntry extends Descriptor {
    repo: string;
    commit: string;
    url: string;
    size: number;
    sha256: string;
}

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
    stub: boolean;
    license: string;
    format: PackageFormat;
    entry: string;
    provides: string[];
    requires: string[];
    uses: string[];
    commands: string[];
    memory: string;
}

export interface Distro {
    core: string[];
    build: string[];
    apps: AppSelection[];
    sources?: Record<string, Source>;
}

export interface Lock {
    version: 1;
    kind: LockKind;
    selection: string;
    packages: CatalogEntry[];
    apps: AppSelection[];
}

export interface SourceSpec {
    url: string;
    version?: string;
}

export interface State {}

export type Access = "system" | "open" | "declared" | "ask";

export type Effect = { resolved: { result: string } } | { parsed: { item: Metadata } } | { packageKey: { key: string } } | { planned: { result: string } } | { linked: { result: string } } | { validated: { valid: boolean } } | { failed: { error: string } } | { modulePlan: { result: string } } | { importsAllowed: { allowed: boolean } } | { sourceAddress: { address: string | undefined } };

export type LockKind = "browser" | "build";

export type Message = { resolve: { request: string } } | { parse: { kind: string; value: string } } | { verifyLock: { expected: string; bytes: number[] } } | { packageKey: { id: string; version: string } } | { installPlan: { request: string } } | { link: { request: string } } | { validate: { kind: string; value: string } } | { modulePlan: { request: string } } | { checkImports: { declared: string[]; actual: string[] } } | { sourceAddress: { source: Source; pinned: string | undefined } } | { acceptRelease: { id: string; source: Source; record: string } };

export type Metadata = { descriptor: Descriptor } | { catalogEntry: CatalogEntry } | { appSelection: AppSelection } | { distro: Distro } | { lock: Lock } | { definition: Definition };

export type PackageFormat = "js-module" | "js" | "html" | "wasm";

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
