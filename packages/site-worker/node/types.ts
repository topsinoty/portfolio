export type Handler = (request: Request) => Promise<Response>;

export type OriginMap = Readonly<{
  site: string;
  preview: string;
  runner: string;
  auth: string;
  github: string;
}>;

export type Running = Readonly<{
  origins: OriginMap;
  close: () => Promise<void>;
}>;
