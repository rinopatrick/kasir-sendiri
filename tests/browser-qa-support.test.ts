import test from 'node:test';
import assert from 'node:assert/strict';
import { browserCandidates, chooseBrowserExecutable, formatBrowserDiscoveryError } from './browser-qa/browser-discovery.ts';

test('browser discovery prefers an explicit executable override', () => {
  const executable = chooseBrowserExecutable({
    env: { KASIR_QA_BROWSER: 'C:/Custom/chrome.exe' },
    platform: 'win32',
    exists: (candidate) => candidate === 'C:/Custom/chrome.exe',
  });
  assert.equal(executable, 'C:/Custom/chrome.exe');
});

test('browser discovery finds system Chrome or Edge candidates on Windows in deterministic order', () => {
  const candidates = browserCandidates('win32', { PROGRAMFILES: 'C:/Program Files' });
  assert.ok(candidates.some((candidate) => candidate.includes('chrome.exe')));
  assert.ok(candidates.some((candidate) => candidate.includes('msedge.exe')));
  const executable = chooseBrowserExecutable({
    env: { PROGRAMFILES: 'C:/Program Files' },
    platform: 'win32',
    exists: (candidate) => candidate.endsWith('msedge.exe'),
  });
  assert.ok(executable.endsWith('msedge.exe'));
});

test('browser discovery failure is actionable and does not suggest automatic download', () => {
  const message = formatBrowserDiscoveryError('win32', ['C:/missing/chrome.exe']);
  assert.match(message, /No system Chrome or Edge executable found/);
  assert.match(message, /KASIR_QA_BROWSER/);
  assert.doesNotMatch(message, /playwright install/i);
});
