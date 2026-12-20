export interface SystemEntry {
  boot(settings: {
    release: string;
    status: HTMLElement;
    button: HTMLButtonElement;
  }): Promise<void>;
}
