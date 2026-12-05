import type { LocationRow } from './types.ts';

/**
 * Operational location defaulting. The server derives the accessible location
 * set from device binding and user scope (bootstrap.accessibleLocationIds);
 * the client must never invent defaults outside it, because presenting a
 * forbidden location only tees up a guaranteed server rejection. Master
 * location rows remain the reference for labels. When nothing is operable the
 * honest answer is null, not a fallback to a forbidden or empty location.
 */
export function operableLocations(locations: readonly LocationRow[], accessibleLocationIds: readonly number[]): LocationRow[] {
  const accessible = new Set(accessibleLocationIds);
  return locations.filter((location) => location.id !== 0 && accessible.has(location.id));
}

export function defaultWorkingLocationId(
  session: { locationId: number | null },
  locations: readonly LocationRow[],
  accessibleLocationIds: readonly number[],
): number | null {
  const operable = operableLocations(locations, accessibleLocationIds);
  if (session.locationId !== null && operable.some((location) => location.id === session.locationId)) {
    return session.locationId;
  }
  return operable[0]?.id ?? null;
}

/**
 * Transfer lane defaults. The source follows the actor's working location
 * because transfer authority is evaluated at the source. The destination is
 * simply the first real different location: goods legitimately move to
 * branches the actor cannot operate in, so the destination is not restricted
 * to the accessible set. Without a valid source there is no lane at all.
 */
export function defaultTransferLocations(
  session: { locationId: number | null },
  locations: readonly LocationRow[],
  accessibleLocationIds: readonly number[],
): { fromLoc: number | null; toLoc: number | null } {
  const fromLoc = defaultWorkingLocationId(session, locations, accessibleLocationIds);
  if (fromLoc === null) return { fromLoc: null, toLoc: null };
  const toLoc = locations.find((location) => location.id !== 0 && location.id !== fromLoc)?.id ?? null;
  return { fromLoc, toLoc };
}

/**
 * Resolves the effective working location from a stored user pick. The pick
 * is a preference, never scope truth: it is honoured exactly while it names
 * an operable location, so a pick taken before a user switch or scope change
 * can never persist as a forbidden selection. Anything else falls back to
 * the scope default, which is honestly null when nothing is operable —
 * location 0 is the in-transit pseudo-location and must never be coerced
 * into a working-location sentinel.
 */
export function workingLocationId(
  preferred: number | null,
  session: { locationId: number | null },
  locations: readonly LocationRow[],
  accessibleLocationIds: readonly number[],
): number | null {
  if (preferred !== null && preferred !== 0 && operableLocations(locations, accessibleLocationIds)
    .some((location) => location.id === preferred)) {
    return preferred;
  }
  return defaultWorkingLocationId(session, locations, accessibleLocationIds);
}

/**
 * Resolves the effective transfer destination from a stored user pick. A
 * destination is valid when it is a real physical location differing from
 * the source; goods legitimately move to branches the actor cannot operate
 * in, so operability is not required. Without a valid source there is no
 * lane at all, and without any differing physical location the honest
 * answer is null rather than a fabricated lane.
 */
export function transferDestinationLocationId(
  preferred: number | null,
  fromLoc: number | null,
  locations: readonly LocationRow[],
): number | null {
  if (fromLoc === null) return null;
  if (preferred !== null && preferred !== 0 && preferred !== fromLoc
    && locations.some((location) => location.id === preferred && location.id !== 0)) {
    return preferred;
  }
  return locations.find((location) => location.id !== 0 && location.id !== fromLoc)?.id ?? null;
}
