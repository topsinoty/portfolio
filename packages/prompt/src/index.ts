import { parse } from 'smol-toml';

export interface PromptState {
  readonly cwd?: string;
  readonly branch?: string;
  readonly status?: string;
  readonly memory?: string;
}

export interface Prompt {
  render(state: PromptState): string;
}

function valueFor(name: string, state: PromptState): string {
  let value: string | undefined;
  switch (name) {
    case 'cwd': {
      value = state.cwd;

      break;
    }
    case 'branch': {
      value = state.branch;

      break;
    }
    case 'status': {
      value = state.status;

      break;
    }
    default: {
      value = state.memory;
    }
  }
  return typeof value === 'string' && value.length > 0 ? value : 'unknown';
}

export function createPrompt(config: string): Prompt {
  const parsed = parse(config);
  const format = typeof parsed['format'] === 'string' ? parsed['format'] : '{cwd}';
  return {
    render: (state) =>
      format
        .replaceAll('{cwd}', () => valueFor('cwd', state))
        .replaceAll('{branch}', () => valueFor('branch', state))
        .replaceAll('{status}', () => valueFor('status', state))
        .replaceAll('{memory}', () => valueFor('memory', state)),
  };
}
