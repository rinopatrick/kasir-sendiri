import type { DatabaseSync } from 'node:sqlite';
import { canAccessLocation, requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';

function allLocationIds(db:DatabaseSync):number[]{return(db.prepare('SELECT id FROM locations WHERE id<>0 ORDER BY id').all() as Array<{id:number}>).map(row=>Number(row.id))}
export function visibleFraudLocations(db:DatabaseSync,actor:ActorContext):number[]{const ids=allLocationIds(db);if(actor.locationId!==null)return canAccessLocation(db,actor,actor.locationId)?[actor.locationId]:[];return ids.filter(id=>canAccessLocation(db,actor,id))}
export function hasFraudReadCapability(db:DatabaseSync,actor:ActorContext):boolean{const locations=visibleFraudLocations(db,actor);if(locations.length===0)return false;return requireCapability(db,actor,'fraud.read',{locationId:actor.locationId??locations[0]}).allowed}
export function canReadGlobalFraudFindings(db:DatabaseSync,actor:ActorContext):boolean{if(actor.locationId!==null||!requireCapability(db,actor,'audit.read').allowed)return false;const ids=allLocationIds(db);return ids.length>0&&ids.every(id=>canAccessLocation(db,actor,id))}
export function canReadFraudFindingScope(db:DatabaseSync,actor:ActorContext,scopeLocationId:number|null):boolean{if(scopeLocationId===null)return canReadGlobalFraudFindings(db,actor);return requireCapability(db,actor,'fraud.read',{locationId:scopeLocationId}).allowed}
export function canReviewFraudFindingScope(db:DatabaseSync,actor:ActorContext,scopeLocationId:number|null):boolean{if(scopeLocationId===null){if(actor.locationId!==null||!requireCapability(db,actor,'audit.read').allowed)return false;const ids=allLocationIds(db);return ids.length>0&&ids.every(id=>requireCapability(db,actor,'fraud.review',{locationId:id}).allowed)}return requireCapability(db,actor,'fraud.review',{locationId:scopeLocationId}).allowed}
