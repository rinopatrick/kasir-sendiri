import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { OpsCheckItem, OpsCheckStatus } from './preflight.ts';

export function parseOpsArgs(args: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || value === undefined || value.startsWith('--')) throw new Error(`argumen tidak valid dekat ${String(key)}`);
    out[key.slice(2)] = value;
    index += 1;
  }
  return out;
}

export function required(options: Record<string, string>, key: string): string {
  const value = options[key];
  if (!value?.trim()) throw new Error(`--${key} wajib diisi`);
  return value;
}

export function printCheckItems(title: string, items: readonly OpsCheckItem[]): void {
  console.log(`\n${title}`);
  for (const entry of items) {
    console.log(`${entry.status} | ${entry.label} | ${entry.detail}`);
    if (entry.status === 'FAIL' && entry.action) console.log(`  TINDAKAN: ${entry.action}`);
  }
}

export function printOverall(status: OpsCheckStatus): void {
  console.log(`\nHASIL AKHIR: ${status}`);
  console.log(status === 'PASS' ? 'Boleh lanjut hanya bila owner tetap memberi approval tertulis sesuai runbook.' : 'STOP. Jangan lanjutkan migration/release sebelum semua FAIL diperbaiki melalui lane sah.');
}

export function writeJsonEvidence(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

function evidenceSequencePath(path: string, sequence: number): string {
  return /\.json$/i.test(path) ? path.replace(/\.json$/i, `-${sequence}.json`) : `${path}-${sequence}`;
}

function isFileExistsError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'EEXIST';
}

export function writeJsonEvidenceNewFile(path: string, value: unknown): string {
  for (let sequence = 1; sequence < 1000; sequence += 1) {
    const candidate = sequence === 1 ? path : evidenceSequencePath(path, sequence);
    try {
      writeJsonEvidence(candidate, value);
      return candidate;
    } catch (error) {
      if (!isFileExistsError(error)) throw error;
    }
  }
  throw new Error(`tidak dapat menemukan nama evidence baru setelah 999 percobaan: ${path}`);
}

export function exitCode(status: OpsCheckStatus): number {
  return status === 'PASS' ? 0 : 1;
}
