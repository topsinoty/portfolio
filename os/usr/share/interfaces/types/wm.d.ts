export interface Area {
    width: number;
    height: number;
}

export interface Config {
    home: string;
}

export interface Desk {
    windows: WindowInfo[];
    workspace: number;
    workspaces: number;
    page: number;
    minWidth: number;
    grabs: Grabs;
    focused?: number;
}

export interface Grabs {
    modifier: Modifier;
    keys: string[];
}

export interface Keys {
    modifier: Modifier;
}

export interface Manager {
    windows: WindowInfo[];
    home: string;
    settings: Settings;
    next: number;
    top: number;
    active: number;
    focused?: number;
    area: Area;
}

export interface Placement {
    x?: number;
    y?: number;
    w?: number;
    h?: number;
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Settings {
    gap: number;
    min_width: number;
    workspaces: number;
    page: number;
    keys: Keys;
    bind: Map<string, string>;
}

export interface Source {
    path: string;
    text: string;
}

export interface WindowInfo {
    id: number;
    pid: number;
    title: string;
    workspace: number;
    rect: Rect;
    state: WindowState;
    z: number;
}

export type Direction = "left" | "right" | "up" | "down";

export type Effect = { opened: { id: number } } | { render: Desk } | { stop: { pid: number } } | { read: { paths: string[] } } | { problems: { problems: string[] } } | { exec: { program: string; args: string[] } } | { open: { program: string; args: string[] } };

export type Message = { create: { pid: number; title: string; workspace?: number; rect?: Placement } } | { focus: { id: number } } | { move: { id: number; rect: Placement } } | { setState: { id: number; state: WindowState } } | { setTitle: { id: number; title: string } } | { close: { id: number } } | { remove: { id: number } } | { switchWorkspace: { workspace: number } } | { focusToward: { direction: Direction } } | "load" | { settings: { sources: Source[] } } | { key: { key: string } } | { resize: { area: Area } };

export type Modifier = "Alt" | "Control" | "Meta";

export type WindowState = "normal" | "maximized" | "minimized";

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: Config);
    static restore(state: Manager): Instance;
    save(): Manager;
    step(message: Message): Effect[];
}

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
