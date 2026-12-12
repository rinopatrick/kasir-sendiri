import { ipSemanticKey, isLoopbackIp, isUnspecifiedIp, parseIpAddress, stripOptionalBrackets, type ParsedIpAddress } from './ip-addresses.ts';

function normalizeHost(host: string): string {
  return stripOptionalBrackets(host);
}

function parseHost(host: string): ParsedIpAddress | null {
  return parseIpAddress(host);
}

function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  if (normalized === 'localhost') return true;
  const parsed = parseHost(host);
  return parsed !== null && isLoopbackIp(parsed);
}

function isWildcardHost(host: string): boolean {
  const normalized = normalizeHost(host);
  if (normalized === '') return true;
  const parsed = parseHost(host);
  return parsed !== null && isUnspecifiedIp(parsed);
}

function validateAllowlistEntry(entry: string): ParsedIpAddress {
  const parsed = parseHost(entry);
  if (parsed === null) throw new Error(`bind allowlist entries must be exact IPv4/IPv6 literals, got: ${entry}`);
  if (isUnspecifiedIp(parsed)) throw new Error('bind allowlist cannot contain wildcard interface addresses');
  if (isLoopbackIp(parsed)) throw new Error('bind allowlist is for non-loopback overlay/interface IPs and cannot contain loopback');
  return parsed;
}

export function parseBindAddressAllowlist(raw: string): string[] {
  if (raw.trim() === '') throw new Error('bind allowlist cannot be empty when configured');
  const entries = raw.split(',').map((entry) => entry.trim());
  if (entries.some((entry) => entry === '')) throw new Error('bind allowlist cannot contain empty entries');
  for (const entry of entries) validateAllowlistEntry(entry);
  return entries;
}

export function assertProductionBindAllowed(input: { host: string; plaintextRemoteAccepted: boolean; allowedBindIPs?: readonly string[] }): { boundHost: string } {
  const boundHost = input.host.trim();
  if (isWildcardHost(boundHost)) {
    throw new Error('refusing wildcard interface bind; production remote access must bind loopback or one explicit overlay interface IP, never 0.0.0.0/::');
  }
  if (isLoopbackHost(boundHost)) return { boundHost };

  const parsedHost = parseHost(boundHost);
  if (parsedHost === null) {
    throw new Error('refusing non-loopback hostname bind; configure one exact overlay interface IP literal instead');
  }
  if (!input.plaintextRemoteAccepted) {
    throw new Error('refusing remote plaintext HTTP; bind loopback or one explicit overlay interface IP and set KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1 only after explicitly accepting the risk');
  }
  const allowed = input.allowedBindIPs ?? [];
  const hostKey = ipSemanticKey(parsedHost);
  const allowedKeys = new Set(allowed.map((entry) => ipSemanticKey(validateAllowlistEntry(entry))));
  if (!allowedKeys.has(hostKey)) {
    throw new Error('refusing non-loopback bind outside explicit owner-approved overlay/interface IP allowlist');
  }
  return { boundHost };
}
