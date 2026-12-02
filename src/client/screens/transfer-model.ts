import type { LocationRow, TransferRecord } from '../types';

export function transferLane(transfer: TransferRecord, locations: LocationRow[]): string {
  const name = (id: number) => locations.find((location) => location.id === id)?.name ?? `#${id}`;
  return `${name(transfer.fromLoc)} → ${name(transfer.toLoc)}`;
}
