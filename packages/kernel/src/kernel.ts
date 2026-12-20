export interface ProcessSpec {
  name: string;
  command: string;
}

export interface Process {
  readonly pid: number;
  readonly name: string;
  readonly command: string;
  readonly startedAt: number;
  readonly status: 'running' | 'stopped';
  readonly exitCode?: number;
}

export interface Mount {
  readonly path: string;
  readonly source: string;
  readonly writable: boolean;
}

export interface Grant {
  readonly handle: number;
  readonly pid: number;
  readonly interface: string;
}

export interface Kernel {
  spawn(spec: ProcessSpec): number;
  stop(pid: number, exitCode: number): void;
  processes(): readonly Process[];
  mount(mount: Mount): void;
  mounts(): readonly Mount[];
  grant(pid: number, interfaceName: string): number;
  grants(pid: number): readonly Grant[];
}

export function createKernel(clock: () => number = Date.now): Kernel {
  let nextPid = 1;
  let nextHandle = 1;
  const processTable = new Map<number, Process>();
  const mountTable: Mount[] = [];
  const grantTable = new Map<number, Grant[]>();

  const getProcess = (pid: number): Process => {
    const process = processTable.get(pid);
    if (!process) {
      throw new Error('PROCESS_NOT_FOUND');
    }
    return process;
  };

  return {
    spawn(spec) {
      const pid = nextPid;
      nextPid += 1;
      processTable.set(pid, {
        pid,
        name: spec.name,
        command: spec.command,
        startedAt: clock(),
        status: 'running',
      });
      grantTable.set(pid, []);
      return pid;
    },
    stop(pid, exitCode) {
      const process = getProcess(pid);
      processTable.set(pid, { ...process, status: 'stopped', exitCode });
      processTable.delete(pid);
      grantTable.delete(pid);
    },
    processes() {
      return processTable
        .values()
        .map((process) => ({ ...process }))
        .toArray();
    },
    mount(mount) {
      if (!mount.path.startsWith('/') || mount.path.includes('..')) {
        throw new Error('INVALID_MOUNT');
      }
      mountTable.push({ ...mount });
    },
    mounts() {
      return mountTable.map((mount) => ({ ...mount }));
    },
    grant(pid, interfaceName) {
      getProcess(pid);
      const grant = { handle: nextHandle, pid, interface: interfaceName };
      nextHandle += 1;
      grantTable.get(pid)?.push(grant);
      return grant.handle;
    },
    grants(pid) {
      return (grantTable.get(pid) ?? []).map((grant) => ({ ...grant }));
    },
  };
}
