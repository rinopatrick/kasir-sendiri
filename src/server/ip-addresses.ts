import { isIP } from 'node:net';
export type ParsedIpAddress =
  | { version: 4; octets: readonly number[] }
  | { version: 6; groups: readonly number[] };

export function stripOptionalBrackets(host: string): string {
  const trimmed = host.trim().toLowerCase();
  const starts = trimmed.startsWith('[');
  const ends = trimmed.endsWith(']');
  if (starts !== ends) return trimmed;
  if (!starts) return trimmed;
  return trimmed.slice(1, -1);
}

function parseIpv4Part(part: string): number | null {
  if (!/^(0|[1-9][0-9]{0,2})$/.test(part)) return null;
  const value = Number(part);
  return value <= 255 ? value : null;
}

function parseIpv4Literal(input: string): readonly number[] | null {
  const parts = input.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map(parseIpv4Part);
  return octets.every((value) => value !== null) ? octets as readonly number[] : null;
}

function validHextet(token: string): boolean {
  return /^[0-9a-f]{1,4}$/.test(token);
}

function parseIpv6Literal(input: string): readonly number[] | null {
  if (input.length === 0 || input.includes('%')) return null;
  let value = input;
  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':');
    if (lastColon < 0) return null;
    const octets = parseIpv4Literal(value.slice(lastColon + 1));
    if (octets === null) return null;
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    value = `${value.slice(0, lastColon + 1)}${high}:${low}`;
  }
  if ((value.match(/::/g) ?? []).length > 1) return null;
  const parseSide = (side: string): readonly string[] | null => {
    if (side.length === 0) return [];
    const tokens = side.split(':');
    if (tokens.some((token) => !validHextet(token))) return null;
    return tokens;
  };
  let tokens: string[];
  if (value.includes('::')) {
    const [leftRaw, rightRaw] = value.split('::');
    const left = parseSide(leftRaw);
    const right = parseSide(rightRaw);
    if (left === null || right === null) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 1) return null;
    tokens = [...left, ...Array.from({ length: missing }, () => '0'), ...right];
  } else {
    const parsed = parseSide(value);
    if (parsed === null || parsed.length !== 8) return null;
    tokens = [...parsed];
  }
  if (tokens.length !== 8) return null;
  return tokens.map((token) => Number.parseInt(token, 16));
}

export function parseIpAddress(host: string): ParsedIpAddress | null {
  const normalized = stripOptionalBrackets(host);
  if (normalized.length === 0 || normalized.includes('[') || normalized.includes(']') || isIP(normalized) === 0) return null;
  if (normalized.includes(':')) {
    const groups = parseIpv6Literal(normalized);
    return groups === null ? null : { version: 6, groups };
  }
  const octets = parseIpv4Literal(normalized);
  return octets === null ? null : { version: 4, octets };
}

export function ipv4MappedOctets(ip: ParsedIpAddress): readonly number[] | null {
  if (ip.version !== 6) return null;
  const groups = ip.groups;
  if (!groups.slice(0, 5).every((group) => group === 0) || groups[5] !== 0xffff) return null;
  return [
    groups[6] >> 8,
    groups[6] & 0xff,
    groups[7] >> 8,
    groups[7] & 0xff,
  ];
}

export function ipSemanticKey(ip: ParsedIpAddress): string {
  if (ip.version === 4) return `4:${ip.octets.join('.')}`;
  const mapped = ipv4MappedOctets(ip);
  if (mapped !== null) return `4:${mapped.join('.')}`;
  return `6:${ip.groups.map((group) => group.toString(16).padStart(4, '0')).join(':')}`;
}

export function isUnspecifiedIp(ip: ParsedIpAddress): boolean {
  if (ip.version === 4) return ip.octets.every((octet) => octet === 0);
  const mapped = ipv4MappedOctets(ip);
  if (mapped !== null) return mapped.every((octet) => octet === 0);
  return ip.groups.every((group) => group === 0);
}

export function isLoopbackIp(ip: ParsedIpAddress): boolean {
  if (ip.version === 4) return ip.octets[0] === 127;
  const mapped = ipv4MappedOctets(ip);
  if (mapped !== null) return mapped[0] === 127;
  return ip.groups.slice(0, 7).every((group) => group === 0) && ip.groups[7] === 1;
}
