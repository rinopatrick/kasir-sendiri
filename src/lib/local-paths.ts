import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export class LocalPathError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export type LocalPathFailure = (code: string, message: string) => never;

export interface LocalPathOptions {
  noun?: string;
  invalidCode?: string;
  requireAbsoluteInput?: boolean;
  rejectTraversal?: boolean;
  fail?: LocalPathFailure;
}

function normalizedOptions(options: LocalPathOptions = {}): Required<Pick<LocalPathOptions, 'noun' | 'invalidCode'>> & LocalPathOptions {
  return { noun: 'artifact', invalidCode: 'invalid_local_path', ...options };
}

function raise(options: LocalPathOptions, code: string, message: string): never {
  if (options.fail !== undefined) options.fail(code, message);
  throw new LocalPathError(code, message);
}

export function isFullyQualifiedAbsoluteLocalPath(path: string, platform: NodeJS.Platform = process.platform): boolean {
  if (platform === 'win32') return /^[A-Za-z]:[\\/]/.test(path);
  return path.startsWith('/');
}

export function hasRemotePathSyntax(path: string): boolean {
  if (path.charCodeAt(0) === 92 || path.startsWith('//')) return true;
  const scheme = /^[A-Za-z][A-Za-z0-9+.-]*:/.exec(path);
  if (scheme !== null) {
    const windowsDrive = scheme[0].length === 2 && (path.charCodeAt(2) === 92 || path[2] === '/');
    if (!windowsDrive) return true;
  }
  return false;
}

export function assertLocalWorkingPath(path: string, options: LocalPathOptions = {}): string {
  const opts = normalizedOptions(options);
  if (path.trim().length === 0 || path.includes('\0')) raise(opts, opts.invalidCode, `${opts.noun} path must be a non-empty local path without NUL`);
  if (hasRemotePathSyntax(path)) raise(opts, 'remote_path_refused', `${opts.noun} artifacts must remain on local working media; network paths are refused`);
  if (opts.requireAbsoluteInput === true && !isFullyQualifiedAbsoluteLocalPath(path)) raise(opts, opts.invalidCode, `${opts.noun} artifacts require an absolute local path`);
  if (opts.rejectTraversal === true && path.split(/[\\/]+/).includes('..')) raise(opts, opts.invalidCode, `${opts.noun} path must not contain traversal segments`);
  const resolved = resolve(path);
  if (hasRemotePathSyntax(resolved)) raise(opts, 'remote_path_refused', `${opts.noun} artifacts must remain on local working media; network paths are refused`);
  if (!isAbsolute(resolved)) raise(opts, opts.invalidCode, `${opts.noun} artifacts require an absolute local path`);
  return resolved;
}

export function canonicalizePathLenient(path: string, options: LocalPathOptions = {}): string {
  const opts = normalizedOptions(options);
  if (existsSync(path)) {
    try {
      return realpathSync(path);
    } catch (error) {
      raise(opts, opts.invalidCode, `${opts.noun} path cannot be canonicalized: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const parent = dirname(path);
  if (parent === path) raise(opts, opts.invalidCode, `${opts.noun} path has no existing local filesystem root`);
  return join(canonicalizePathLenient(parent, opts), basename(path));
}

export function assertCanonicalLocalPath(path: string, options: LocalPathOptions = {}): void {
  const opts = normalizedOptions(options);
  if (hasRemotePathSyntax(path)) raise(opts, 'remote_path_refused', `canonical ${opts.noun} artifact path is remote; network paths are refused`);
  if (!isAbsolute(path)) raise(opts, opts.invalidCode, `canonical ${opts.noun} artifact path is not absolute`);
}

export function canonicalExistingLocalPath(path: string, options: LocalPathOptions = {}): string {
  const opts = normalizedOptions(options);
  const lexical = assertLocalWorkingPath(path, opts);
  const canonical = realpathSync(lexical);
  assertCanonicalLocalPath(canonical, opts);
  return canonical;
}

export function samePath(left: string, right: string): boolean {
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

export function pathWithin(root: string, candidate: string): boolean {
  const comparableRoot = process.platform === 'win32' ? root.toLowerCase() : root;
  const comparableCandidate = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
  const rel = relative(comparableRoot, comparableCandidate);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

export function pathBelow(root: string, candidate: string): boolean {
  return pathWithin(root, candidate) && !samePath(root, candidate);
}

export function prepareContainedDirectory(rootInput: string, childSegment: string, options: LocalPathOptions = {}): string {
  const opts = normalizedOptions(options);
  if (childSegment === '' || childSegment === '.' || childSegment === '..' || childSegment !== basename(childSegment)) {
    raise(opts, opts.invalidCode, `${opts.noun} artifact directory segment is invalid`);
  }
  const lexicalRoot = assertLocalWorkingPath(rootInput, opts);
  const prospectiveRoot = canonicalizePathLenient(lexicalRoot, opts);
  assertCanonicalLocalPath(prospectiveRoot, opts);
  if (!pathWithin(lexicalRoot, prospectiveRoot)) raise(opts, 'path_escape_refused', `symlink, junction, or reparse point escapes the caller-supplied local ${opts.noun} root`);
  mkdirSync(prospectiveRoot, { recursive: true });
  let root: string;
  try {
    root = realpathSync(prospectiveRoot);
  } catch (error) {
    raise(opts, opts.invalidCode, `${opts.noun} root cannot be canonicalized: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertCanonicalLocalPath(root, opts);
  if (!samePath(root, prospectiveRoot)) raise(opts, 'path_escape_refused', `${opts.noun} root changed while canonicalizing; symlink or reparse escape refused`);
  const intendedDirectory = join(root, childSegment);
  mkdirSync(intendedDirectory, { recursive: true });
  let directory: string;
  try {
    directory = realpathSync(intendedDirectory);
  } catch (error) {
    raise(opts, opts.invalidCode, `${opts.noun} artifact directory cannot be canonicalized: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertCanonicalLocalPath(directory, opts);
  if (!pathBelow(root, directory)) raise(opts, 'path_escape_refused', `symlink, junction, or reparse point escapes the approved local ${opts.noun} root`);
  return directory;
}
