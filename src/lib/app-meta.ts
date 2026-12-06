import { readFileSync } from 'node:fs';

let cachedVersion: string | null = null;

export function applicationVersion(): string {
  if (cachedVersion !== null) return cachedVersion;
  const raw = readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
  const parsed = JSON.parse(raw) as { version?: unknown };
  if (typeof parsed.version !== 'string' || parsed.version.trim().length === 0 || parsed.version.length > 100) {
    throw new Error('package version is missing or invalid');
  }
  cachedVersion = parsed.version;
  return cachedVersion;
}
