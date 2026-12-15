import { ApiError } from './router.ts';

/**
 * Query strings in this API are scalar-valued: no route contract uses repeated
 * keys as an array encoding. Rejecting repetitions at the edge prevents a
 * proxy/client mismatch from silently collapsing two different caller intents.
 */
export function assertNoDuplicateQueryKeys(searchParams: URLSearchParams, keys?: readonly string[]): void {
  const keysToCheck = keys ?? [...new Set(searchParams.keys())];
  for (const key of keysToCheck) {
    if (searchParams.getAll(key).length > 1) {
      throw new ApiError(400, 'validation', `query key ${key} must not be repeated`);
    }
  }
}

export function assertQueryKeys(searchParams: URLSearchParams, allowed: readonly string[]): void {
  for (const key of new Set(searchParams.keys())) {
    if (!allowed.includes(key)) throw new ApiError(400, 'validation', `query contains unknown key ${key}`);
  }
  assertNoDuplicateQueryKeys(searchParams, allowed);
}

export function singleValueQueryObject(searchParams: URLSearchParams): Record<string, string> {
  assertNoDuplicateQueryKeys(searchParams);
  return Object.fromEntries(searchParams.entries());
}
