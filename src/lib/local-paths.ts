import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export type LocalPathFailure = (code: string, message: string) => never;

export function hasRemotePathSyntax(path: string): boolean {
  if (path.charCodeAt(0) === 92 || path.startsWith('//')) return true;
  const scheme = /^[A-Za-z][A-Za-z0-9+.-]*:/.exec(path);
  if (scheme !== null) {
    const windowsDrive = scheme[0].length === 2 && (path.charCodeAt(2) === 92 || path[2] === '/');
    if (!windowsDrive) return true;
  }
  return false;
}

export function assertLocalWorkingPath(path: string, fail: LocalPathFailure, artifactLabel: string): string {
  if (path.trim().length === 0 || path.includes('\0')) fail('invalid_local_path', `${artifactLabel} path must be a non-empty local path without NUL`);
  if (hasRemotePathSyntax(path)) fail('remote_path_refused', `${artifactLabel} artifacts must remain on local working media; network paths are refused`);
  const resolved = resolve(path);
  if (hasRemotePathSyntax(resolved)) fail('remote_path_refused', `${artifactLabel} artifacts must remain on local working media; network paths are refused`);
  if (!isAbsolute(resolved)) fail('invalid_local_path', `${artifactLabel} artifacts require an absolute local path`);
  return resolved;
}

export function canonicalizePathLenient(path: string, fail: LocalPathFailure, artifactLabel: string): string {
  if (existsSync(path)) {
    try {
      return realpathSync(path);
    } catch (error) {
      fail('invalid_local_path', `${artifactLabel} path cannot be canonicalized: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const parent = dirname(path);
  if (parent === path) fail('invalid_local_path', `${artifactLabel} path has no existing local filesystem root`);
  return join(canonicalizePathLenient(parent, fail, artifactLabel), basename(path));
}

export function assertCanonicalLocalPath(path: string, fail: LocalPathFailure, artifactLabel: string): void {
  if (hasRemotePathSyntax(path)) fail('remote_path_refused', `canonical ${artifactLabel} artifact path is remote; network paths are refused`);
  if (!isAbsolute(path)) fail('invalid_local_path', `canonical ${artifactLabel} artifact path is not absolute`);
}

export function canonicalExistingLocalPath(path: string, fail: LocalPathFailure, artifactLabel: string): string {
  const lexical = assertLocalWorkingPath(path, fail, artifactLabel);
  const canonical = realpathSync(lexical);
  assertCanonicalLocalPath(canonical, fail, artifactLabel);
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

export function prepareContainedDirectory(rootInput: string, childSegment: string, fail: LocalPathFailure, artifactLabel: string): string {
  if (childSegment === '' || childSegment === '.' || childSegment === '..' || childSegment !== basename(childSegment)) {
    fail('invalid_local_path', `${artifactLabel} artifact directory segment is invalid`);
  }
  const lexicalRoot = assertLocalWorkingPath(rootInput, fail, artifactLabel);
  const prospectiveRoot = canonicalizePathLenient(lexicalRoot, fail, artifactLabel);
  assertCanonicalLocalPath(prospectiveRoot, fail, artifactLabel);
  if (!pathWithin(lexicalRoot, prospectiveRoot)) fail('path_escape_refused', `symlink, junction, or reparse point escapes the caller-supplied local ${artifactLabel} root`);
  mkdirSync(prospectiveRoot, { recursive: true });
  let root: string;
  try {
    root = realpathSync(prospectiveRoot);
  } catch (error) {
    fail('invalid_local_path', `${artifactLabel} root cannot be canonicalized: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertCanonicalLocalPath(root, fail, artifactLabel);
  if (!samePath(root, prospectiveRoot)) fail('path_escape_refused', `${artifactLabel} root changed while canonicalizing; symlink or reparse escape refused`);
  const intendedDirectory = join(root, childSegment);
  mkdirSync(intendedDirectory, { recursive: true });
  let directory: string;
  try {
    directory = realpathSync(intendedDirectory);
  } catch (error) {
    fail('invalid_local_path', `${artifactLabel} artifact directory cannot be canonicalized: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertCanonicalLocalPath(directory, fail, artifactLabel);
  if (!pathBelow(root, directory)) fail('path_escape_refused', `symlink, junction, or reparse point escapes the approved local ${artifactLabel} root`);
  return directory;
}
