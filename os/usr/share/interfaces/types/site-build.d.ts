export interface BuildOptions {
    profiles: "all" | ReadonlyArray<string>;
    sourceDateEpoch: number;
    releaseId: string;
    origin: string;
    base: string;
    features: Record<string, boolean>;
}

export interface BuildRequest {
    files: Map<string, Uint8Array>;
    options: BuildOptions;
}

export interface BuildResponse {
    files: Map<string, Uint8Array>;
    diagnostics: Diagnostic[];
    ok: boolean;
}

export interface Diagnostic {
    code: Code;
    severity: Severity;
    path: string;
    message: string;
    line: number;
    column: number;
}

export interface SiteBuild {}

export type Code = "E_PARSE" | "E_SCHEMA" | "E_REF" | "E_FACT" | "E_TEMPLATE" | "E_MISSING" | "E_PROFILE" | "E_PATH" | "E_LIMIT" | "E_TODO";

export type Effect = { built: BuildResponse };

export type Message = { build: BuildRequest };

export type Severity = "error" | "warning";

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: SiteBuild);
    static restore(state: SiteBuild): Instance;
    save(): SiteBuild;
    step(message: Message): Effect[];
}

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
