import type { IncomingMessage } from 'node:http';
import { ipSemanticKey, isLoopbackIp, isUnspecifiedIp, parseIpAddress } from './ip-addresses.ts';

export interface TransportSecurityOptions {
  trustedProxyIPs?: readonly string[];
}

export interface TransportSecurityDecision {
  transport: 'http' | 'https';
  trustedProxy: boolean;
  rejectReason: string | null;
}

function validateTrustedProxyEntry(entry: string): void {
  const parsed = parseIpAddress(entry);
  if (parsed === null) throw new Error(`trusted proxy entries must be exact IPv4/IPv6 literals, got: ${entry}`);
  if (isUnspecifiedIp(parsed)) throw new Error('trusted proxy entries cannot be wildcard interface addresses');
}

export function validateTrustedProxyIPs(entries: readonly string[]): readonly string[] {
  if (!Array.isArray(entries)) throw new TypeError('trustedProxyIPs must be an array of exact IP literals');
  for (const entry of entries) {
    if (typeof entry !== 'string' || entry.trim() !== entry || entry === '') throw new Error('trusted proxy entries must be non-empty trimmed IP literals');
    validateTrustedProxyEntry(entry);
  }
  return Object.freeze([...entries]);
}

export function parseTrustedProxyIPList(raw: string): string[] {
  if (raw.trim() === '') throw new Error('trusted proxy allowlist cannot be empty when configured');
  const entries = raw.split(',').map((entry) => entry.trim());
  if (entries.some((entry) => entry === '')) throw new Error('trusted proxy allowlist cannot contain empty entries');
  return [...validateTrustedProxyIPs(entries)];
}

/**
 * Evaluates the backend transport contract without trusting client-controlled
 * forwarding headers by default. When trusted proxies are configured, every
 * non-loopback plaintext request must arrive from one of those exact proxy IP
 * literals and the proxy must forward exactly `X-Forwarded-Proto: https`.
 * Anything else fails closed; in particular, forwarded plaintext is never
 * treated as a valid remote deployment state.
 */
export function evaluateTransportSecurity(request: IncomingMessage, trustedProxyIPs: readonly string[]): TransportSecurityDecision {
  if ((request.socket as unknown as { encrypted?: boolean }).encrypted === true) {
    return { transport: 'https', trustedProxy: false, rejectReason: null };
  }
  if (trustedProxyIPs.length === 0) {
    return { transport: 'http', trustedProxy: false, rejectReason: null };
  }

  const remoteAddress = request.socket.remoteAddress ?? '';
  const remoteIp = parseIpAddress(remoteAddress);
  const trustedKeys = new Set(trustedProxyIPs.map((entry) => ipSemanticKey(parseIpAddress(entry)!)));
  const trustedProxy = remoteIp !== null && trustedKeys.has(ipSemanticKey(remoteIp));
  if (trustedProxy) {
    const forwarded = request.headers['x-forwarded-proto'];
    if (typeof forwarded === 'string' && forwarded === 'https') {
      return { transport: 'https', trustedProxy: true, rejectReason: null };
    }
    return {
      transport: 'http',
      trustedProxy: true,
      rejectReason: 'trusted proxy must forward exactly X-Forwarded-Proto: https',
    };
  }

  if (remoteIp !== null && isLoopbackIp(remoteIp)) {
    return { transport: 'http', trustedProxy: false, rejectReason: null };
  }
  return {
    transport: 'http',
    trustedProxy: false,
    rejectReason: 'remote request did not arrive through a trusted proxy',
  };
}
