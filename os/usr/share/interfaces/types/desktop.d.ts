import type { Call, Reply } from "./core";
export type { Call, Reply };

export interface Config {
    home: string;
}

export interface Keys {
    modifier: Modifier;
}

export interface PickerSettings {
    position: Position;
    lines: number;
    sources: SourceKind[];
}

export interface SearchEntry {
    value: string;
    label: string;
    kind: string;
    description?: string;
}

export interface SearchSource {
    name: string;
    description: string;
}

export interface State {
    home: string;
    wm: WmSettings;
    picker: PickerSettings;
}

export interface WmSettings {
    gap: number;
    min_width: number;
    keys: Keys;
}

export type Direction = "left" | "right" | "up" | "down";

export type Effect = { call: { request: number; call: Call } } | { settings: { wm: WmSettings; picker: PickerSettings; problems: string[] } } | { found: { id: number; paths: string[] } } | { shortcut: { actions: Shortcut[] } } | { storageText: { text: string } } | { searchEntries: { entries: SearchEntry[] } };

export type Message = "load" | { walk: { id: number; roots: string[] } } | { shortcut: { key: string; modified: boolean; repeat: boolean; focused: number | undefined } } | { storage: { backend: string; readOnly: boolean } } | { searchEntries: { apps: SearchSource[]; commands: SearchSource[]; files: string[] } } | { replied: { request: number; reply: Reply } } | { failed: { request: number; error: string } };

export type Modifier = "Alt" | "Control" | "Meta";

export type Position = "top" | "centre";

export type Shortcut = "openTerminal" | "search" | "focusPage" | "focusWindow" | { close: { id: number } } | { focusToward: { direction: Direction } } | { switchWorkspace: { workspace: number } };

export type SourceKind = "apps" | "commands" | "files";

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
