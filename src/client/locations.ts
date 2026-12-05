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
