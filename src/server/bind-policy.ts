function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^\[|\]$/g, '');
}

function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return normalized === 'localhost'
    || normalized === '::1'
    || normalized === '127.0.0.1'
    || /^127\./.test(normalized);
}

function isWildcardHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return normalized === '0.0.0.0'
    || normalized === '::'
    || normalized === '::ffff:0.0.0.0'
    || normalized === '';
}

export function assertProductionBindAllowed(input: { host: string; plaintextRemoteAccepted: boolean }): { boundHost: string } {
  const boundHost = input.host.trim();
  if (isWildcardHost(boundHost)) {
    throw new Error('refusing wildcard interface bind; production remote access must bind loopback or one explicit overlay interface IP, never 0.0.0.0/::');
  }
  if (!isLoopbackHost(boundHost) && !input.plaintextRemoteAccepted) {
    throw new Error('refusing remote plaintext HTTP; bind loopback or one explicit overlay interface IP and set KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1 only after explicitly accepting the risk');
  }
  return { boundHost };
}
