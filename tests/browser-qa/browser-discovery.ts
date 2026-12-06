import { existsSync } from 'node:fs';

export interface BrowserDiscoveryInput {
  env?: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
  exists?: (candidate: string) => boolean;
}

function windowsCandidates(env: Record<string, string | undefined>): string[] {
  const roots = [
    env.PROGRAMFILES,
    env['PROGRAMFILES(X86)'],
    env.LOCALAPPDATA,
  ].filter((value): value is string => typeof value === 'string' && value.length > 0);
  const chromeNames = ['Google/Chrome/Application/chrome.exe'];
  const edgeNames = ['Microsoft/Edge/Application/msedge.exe'];
  return [
    ...roots.flatMap((root) => chromeNames.map((suffix) => `${root}/${suffix}`)),
    ...roots.flatMap((root) => edgeNames.map((suffix) => `${root}/${suffix}`)),
  ];
}

export function browserCandidates(platform: NodeJS.Platform, env: Record<string, string | undefined>): string[] {
  if (platform === 'win32') return windowsCandidates(env);
  if (platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ];
  }
  return [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ];
}

export function chooseBrowserExecutable(input: BrowserDiscoveryInput = {}): string {
  const env = input.env ?? process.env;
  const platform = input.platform ?? process.platform;
  const exists = input.exists ?? existsSync;
  const explicit = env.KASIR_QA_BROWSER;
  if (explicit !== undefined && explicit.trim() !== '') {
    if (exists(explicit)) return explicit;
    throw new Error(`KASIR_QA_BROWSER points to a missing executable: ${explicit}`);
  }
  const candidates = browserCandidates(platform, env);
  const found = candidates.find((candidate) => exists(candidate));
  if (found !== undefined) return found;
  throw new Error(formatBrowserDiscoveryError(platform, candidates));
}

export function formatBrowserDiscoveryError(platform: NodeJS.Platform, candidates: readonly string[]): string {
  return [
    `No system Chrome or Edge executable found for platform ${platform}.`,
    'Install Chrome or Edge, or set KASIR_QA_BROWSER to the full executable path.',
    'The harness intentionally uses playwright-core with an existing system browser and never downloads a browser automatically.',
    `Checked: ${candidates.join(', ') || '(no platform candidates)'}`,
  ].join('\n');
}
