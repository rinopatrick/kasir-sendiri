import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../src/identity/types.ts';

export function parseEm0Args(args: readonly string[], required: string[] = []): Record<string,string> {
  const out: Record<string,string> = {};
  for (let index=0; index<args.length; index+=1) {
    const key=args[index];
    if (!key.startsWith('--')) throw new Error(`unknown argument: ${key}`);
    const value=args[index+1];
    if (value===undefined || value.startsWith('--')) throw new Error(`${key} requires a value`);
    out[key.slice(2)]=value;
    index+=1;
  }
  for (const key of required) if (!out[key]) throw new Error(`--${key} is required`);
  return out;
}

export function em0OwnerActor(db: DatabaseSync): ActorContext {
  const row = db.prepare("SELECT u.id,u.username,u.display_name FROM auth_users u JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id WHERE r.key='owner' ORDER BY u.rowid LIMIT 1").get() as {id:string;username:string;display_name:string}|undefined;
  if (!row) throw new Error('EM-0 rehearsal fixture has no owner user');
  return { userId:row.id, username:row.username, displayName:row.display_name, sessionId:'em0-rehearsal-session', deviceId:'em0-device', deviceType:'backoffice', locationId:null, roles:['owner'], isRemote:false, authVersion:1, credentialKind:'password' };
}

export function writeEm0Report(reportPath: string, report: unknown): void {
  mkdirSync(dirname(reportPath),{recursive:true});
  writeFileSync(reportPath,`${JSON.stringify(report,null,2)}\n`,{encoding:'utf8',flag:'wx'});
}

export function em0OperationalStatus(): Record<string,unknown> {
  return { posture:'rehearsal_tooling_only', productionRestoreActive:false, plaintextExportOffDeviceActive:false, networkBackupActive:false };
}
