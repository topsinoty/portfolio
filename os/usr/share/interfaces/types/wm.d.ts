export interface Area {
    width: number;
    height: number;
}

export interface Config {
    gap?: number;
    workspaces?: number;
}

export interface Desk {
    windows: WindowInfo[];
    workspace: number;
    focused?: number;
}

export interface Manager {
    windows: WindowInfo[];
    gap: number;
    workspaces: number;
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

export type Effect = { opened: { id: number } } | { render: Desk } | { stop: { pid: number } };

export type Message = { create: { pid: number; title: string; workspace?: number; rect?: Placement } } | { focus: { id: number } } | { move: { id: number; rect: Placement } } | { setState: { id: number; state: WindowState } } | { setTitle: { id: number; title: string } } | { close: { id: number } } | { remove: { id: number } } | { switchWorkspace: { workspace: number } } | { focusToward: { direction: Direction } } | { configure: { gap: number } } | { resize: { area: Area } };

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
