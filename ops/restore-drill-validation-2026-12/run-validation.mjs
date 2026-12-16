import { spawn, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { request } from 'node:http';
import net from 'node:net';
import { configureBackupCatalog } from '../../src/backup/catalog.ts';
import { decryptSnapshotBytes } from '../../src/backup/crypto-envelope.ts';
import { registerBackupPublicKey } from '../../src/backup/key-management.ts';
import { createProtectedBackup, verifyProtectedBackupAuthenticity } from '../../src/backup/protected-service.ts';
import { runProtectedRestoreDrill } from '../../src/backup/restore-drill.ts';
import { createEd25519Signer } from '../../src/backup/signing.ts';
import { applyMigrations } from '../../src/db/schema.ts';
import { bootstrapOwner } from '../../src/identity/bootstrap.ts';
import { seedIdentityRoles } from '../../src/identity/authorization.ts';
import { applicationVersion } from '../../src/lib/app-meta.ts';
import { ensureDevSeed } from '../../src/server/seed.ts';

const repo=process.cwd();
const evidenceDir=join(repo,'ops','restore-drill-validation-2026-12');
const evidencePath=join(evidenceDir,'restore-drill-validation-evidence.json');
const ownerArtifactPath=join(evidenceDir,'owner-restore-drill-artifact.json');
const temp=mkdtempSync(join(tmpdir(),'kasir-restore-validation-'));
const APP_VERSION=applicationVersion();
const PASSWORD=`restore-validation-${randomUUID()}`;
const wallStart=Date.now();
const ms=t=>Math.round((performance.now()-t)*1000)/1000;
const sha=b=>createHash('sha256').update(b).digest('hex');
const out=(p,v)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,JSON.stringify(v,null,2)+'\n')};
const count=(db,t)=>Number(db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c);
function keys(){const pub={type:'spki',format:'pem'},priv={type:'pkcs8',format:'pem'};return{recovery:generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:pub,privateKeyEncoding:priv}),signing:generateKeyPairSync('ed25519',{publicKeyEncoding:pub,privateKeyEncoding:priv})}}
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p}
function http(port,method,path,body,headers={}){const t=performance.now(),payload=body===undefined?'':JSON.stringify(body);return new Promise((res,rej)=>{const req=request({host:'127.0.0.1',port,path,method,headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),...headers}},r=>{let text='';r.on('data',c=>text+=c);r.on('end',()=>res({status:r.statusCode??0,json:text?JSON.parse(text):null,headers:r.headers,durationMs:ms(t)}))});req.on('error',rej);req.end(payload)})}
function cookies(v){if(!Array.isArray(v))throw Error('missing set-cookie');return v.map(x=>x.split(';')[0]).join('; ')}
function need(label,r,status){if(r.status!==status)throw Error(`${label} status ${r.status}: ${JSON.stringify(r.json)}`)}
function listen(child){const t=performance.now();let output='';return new Promise((res,rej)=>{const timer=setTimeout(()=>rej(Error('server listen timeout '+output)),15000);child.stdout.on('data',c=>{output+=c;if(output.includes('KasirSendiri API listening')){clearTimeout(timer);res({durationMs:ms(t),output})}});child.stderr.on('data',c=>output+=c);child.once('exit',c=>rej(Error(`server exited ${c}: ${output}`)))})}
function exit(child){return new Promise((res,rej)=>{const timer=setTimeout(()=>rej(Error('server shutdown timeout')),10000);child.once('exit',(c,signal)=>{clearTimeout(timer);res({exitCode:c,signal})})})}
function cleanupWorkRoot(target){try{rmSync(temp,{recursive:true,force:true});target.temporaryWorkRootRemoved=true}catch(error){target.temporaryWorkRootRemoved=false;target.temporaryWorkRootCleanupError=error instanceof Error?error.message:String(error)}}

const evidence={schemaVersion:1,lane:'validate-restore-drill-full',generatedAt:new Date().toISOString(),repo:{branch:spawnSync('git',['branch','--show-current'],{encoding:'utf8'}).stdout.trim(),commit:spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim()},environment:{platform:process.platform,node:process.version,appVersion:APP_VERSION},workRoot:'ephemeral-temp-workroot-not-preserved',phases:{},findings:[],credentialPolicy:'validation credentials are ephemeral and intentionally not written to evidence'};
try{
 let t=performance.now();
 const ownerWork=join(temp,'owner-script-work');
 const run=spawnSync(process.execPath,['scripts/drill/run-drills.ts','--drill','restore','--work-dir',ownerWork,'--artifact',ownerArtifactPath],{cwd:repo,encoding:'utf8'});
 evidence.phases.ownerRestoreDrillScript={command:'node scripts/drill/run-drills.ts --drill restore --work-dir <temp> --artifact ops/restore-drill-validation-2026-12/owner-restore-drill-artifact.json',exitCode:run.status,durationMs:ms(t),stdoutBytes:run.stdout.length,stderrBytes:run.stderr.length};
 if(run.status!==0)throw Error(`owner drill failed: ${run.stderr||run.stdout}`);
 const ownerArtifact=JSON.parse(readFileSync(ownerArtifactPath,'utf8'));
 evidence.ownerDrill={status:ownerArtifact.status,protectedDrillStatus:ownerArtifact.evidence.protectedDrill.status,protectedDrillDurationMs:ownerArtifact.evidence.protectedDrill.durationMs,semanticEquality:ownerArtifact.evidence.semanticEquality,legacyForwardRestoreMatrix:ownerArtifact.evidence.legacyForwardRestoreMatrix.map(x=>({sourceSchemaVersion:x.sourceSchemaVersion,targetSchemaVersion:x.targetSchemaVersion,status:x.status,durationMs:x.drill.durationMs}))};

 t=performance.now();
 const sourceDbPath=join(temp,'source','source.sqlite');mkdirSync(dirname(sourceDbPath),{recursive:true});
 const db=new DatabaseSync(sourceDbPath);applyMigrations(db);seedIdentityRoles(db);ensureDevSeed(db);
 db.prepare('INSERT OR IGNORE INTO installation_identity(id,installation_id) VALUES (1,?)').run(randomUUID());
 const bootstrapped=bootstrapOwner(db,{username:'restore-owner',displayName:'Restore Owner',password:PASSWORD,deviceName:'restore validation device',locationId:1});
 const owner={userId:bootstrapped.userId,username:'restore-owner',displayName:'Restore Owner',sessionId:bootstrapped.session.sessionId,deviceId:bootstrapped.deviceId,deviceType:'backoffice',locationId:1,roles:['owner'],isRemote:false,authVersion:1,credentialKind:'password'};
 db.prepare(`INSERT INTO movements(id,type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,actor_id,qty_scaled,unit_cost,unit_cost_minor) VALUES (1,'purchase',1,20,NULL,1,NULL,'2026-01-05T00:00:00.000Z',?,?,?,20000000,9000,900000)`).run(owner.deviceId,'restore-move-purchase',owner.userId);
 const keypair=keys();
 registerBackupPublicKey(db,owner,{keyKind:'recovery',publicKeyPem:keypair.recovery.publicKey,ownerDecisionRef:'ADR-0019-BR-G4',custodyCopies:[{copyLabel:'validation-owner-copy',storageClass:'offline_usb',custodianLabel:'owner',separationAssertion:'Validation copy is separate from shop media.'},{copyLabel:'validation-lockbox-copy',storageClass:'offline_usb',custodianLabel:'lockbox',separationAssertion:'Validation second copy is separate from owner copy.'}]});
 const signingEpoch=registerBackupPublicKey(db,owner,{keyKind:'signing',publicKeyPem:keypair.signing.publicKey,ownerDecisionRef:'ADR-0019-BR-G18'});
 const catalogPath=join(temp,'catalog','backup-catalog.jsonl');mkdirSync(dirname(catalogPath),{recursive:true});
 configureBackupCatalog(db,owner,{catalogPath,ownerControlled:true,writeProtected:true,offsiteOrSeparated:true,ownerDecisionRef:'ADR-0019-BR-G18',ownerApproval:true});
 const signer=createEd25519Signer({privateKeyPem:keypair.signing.privateKey,keyEpochId:signingEpoch.id});
 evidence.phases.prepareProtectedSource={durationMs:ms(t),operatorProvisioned:true,stockPurchaseMovement:true,externalAttachmentCoverage:'covered_by_owner_script_not_duplicated_in_controlled_server_fixture'};

 t=performance.now();
 const backupRoot=join(temp,'protected-backup');
 const backup=createProtectedBackup(db,owner,{backupRoot,kind:'manual',appVersion:APP_VERSION,signer});
 evidence.phases.createProtectedBackup={durationMs:ms(t),backupId:backup.id,installationId:backup.installationId,schemaVersion:backup.schemaVersion,snapshotBytes:backup.snapshotBytes};

 t=performance.now();
 const verification=verifyProtectedBackupAuthenticity(db,owner,backup.id,{catalogPath,signer});
 evidence.phases.verifyProtectedBackup={durationMs:ms(t),result:verification.result,payloadHashMatch:verification.payloadHashMatch,manifestHashMatch:verification.manifestHashMatch,signatureValid:verification.signatureValid,catalogAnchorValid:verification.catalogAnchorValid,artifactScanResult:verification.artifactScanResult,reason:verification.reason};
 if(verification.result!=='pass')throw Error(`verification failed: ${verification.reason}`);

 t=performance.now();
 const drill=runProtectedRestoreDrill(db,owner,backup.id,{scratchRoot:join(temp,'protected-scratch'),appVersion:APP_VERSION,catalogPath,signer,ownerRecoveryPrivateKeyPem:keypair.recovery.privateKey,runNegativeTamperCase:true});
 evidence.phases.protectedRestoreDrill={durationMs:ms(t),serviceReportedDurationMs:drill.durationMs,status:drill.status,drillRunId:drill.drillRunId,backupId:drill.backupId,authenticityResult:drill.authenticityResult,scratchRestoreResult:drill.scratchRestoreResult,integrityCheckResult:drill.integrityCheckResult,semanticSmokeResult:drill.semanticSmokeResult,artifactScanResult:drill.artifactScanResult,continuityEnforcementResult:drill.continuityEnforcementResult,appCompatibilityResult:drill.appCompatibilityResult,schemaCompatibilityResult:drill.schemaCompatibilityResult,installationMatchResult:drill.installationMatchResult,manifestVersionProved:drill.manifestVersionProved,packageFormatProved:drill.packageFormatProved,destinationIsolationProved:drill.destinationIsolationProved,negativeTamperResult:drill.negativeTamperResult,productionActivationAttempted:drill.productionActivationAttempted,productionDataTouched:drill.productionDataTouched,encryptionProved:drill.encryptionProved,plaintextSha256Match:drill.plaintextSha256Match,failureReason:drill.failureReason};
 if(drill.status!=='pass')throw Error(`restore drill failed: ${drill.failureReason}`);

 t=performance.now();
 const protection=db.prepare('SELECT payload_path FROM backup_payload_protection WHERE backup_id=?').get(backup.id);
 const plaintext=decryptSnapshotBytes({packageBytes:readFileSync(protection.payload_path),ownerRecoveryPrivateKeyPem:keypair.recovery.privateKey}).plaintext;
 const bootRoot=join(temp,'restored-server-root');mkdirSync(bootRoot,{recursive:true});
 const bootDbPath=join(bootRoot,'kasir-sendiri.sqlite');writeFileSync(bootDbPath,plaintext,{flag:'wx'});
 evidence.phases.materializeRestoreToSeparateLocation={durationMs:ms(t),databasePathSeparated:bootDbPath!==sourceDbPath,databaseBytes:plaintext.length,databaseSha256:sha(plaintext)};
 db.close();

 t=performance.now();
 const port=await freePort();
 const child=spawn(process.execPath,['src/server/index.ts'],{cwd:repo,env:{...process.env,KASIR_DATA_ROOT:bootRoot,PORT:String(port),KASIR_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
 try{
  const booted=await listen(child);
  evidence.phases.bootServerFromRestoredData={durationMs:ms(t),serviceReportedStartupMs:booted.durationMs,port,status:'listening'};
  const login=await http(port,'POST','/api/auth/login',{username:'restore-owner',password:PASSWORD},{cookie:`ks_device=${bootstrapped.deviceSecret}`});need('login',login,200);
  const auth={cookie:cookies(login.headers['set-cookie']),'x-csrf-token':login.json.csrfToken};
  evidence.phases.loginRestoredOperator={durationMs:login.durationMs,status:login.status,userId:login.json.user.id,deviceId:login.json.device.id};
  const open=await http(port,'POST','/api/drawer/open',{locationId:1,openingFloat:100000,openingFloatMinor:'10000000',idempotencyKey:`restore-open-${randomUUID()}`},auth);need('open drawer',open,201);
  const cashSessionId=open.json.sessionId;evidence.phases.smokeOpenDrawer={durationMs:open.durationMs,status:open.status,cashSessionId};
  const saleBody={locationId:1,cashSessionId,idempotencyKey:`restore-sale-${randomUUID()}`,lines:[{itemId:1,qtyExact:'1',unitPriceMinor:'1200000',discountPercentExact:'0'}],payments:[{channelCode:'cash',amountMinor:'1200000'}]};
  const sale=await http(port,'POST','/api/sales',saleBody,auth);need('sale',sale,201);
  evidence.phases.smokeCreateSale={durationMs:sale.durationMs,status:sale.status,saleRef:sale.json.refId,totalMinor:sale.json.totalMinor,totalTenderedMinor:sale.json.totalTenderedMinor,exactStatus:sale.json.exactStatus};
  const replay=await http(port,'POST','/api/sales',saleBody,auth);need('sale replay',replay,201);
  evidence.phases.smokeIdempotentSaleReplay={durationMs:replay.durationMs,status:replay.status,sameSaleRef:replay.json.refId===sale.json.refId,saleRef:replay.json.refId};
  if(replay.json.refId!==sale.json.refId)throw Error('idempotent replay returned different sale ref');
  const close=await http(port,'POST','/api/drawer/close',{sessionId:cashSessionId,countedCash:112000,countedCashMinor:'11200000',idempotencyKey:`restore-close-${randomUUID()}`,note:'restore validation smoke close'},auth);need('close drawer',close,201);
  evidence.phases.smokeCloseDrawer={durationMs:close.durationMs,status:close.status,cashSessionId,expectedCashMinor:close.json.expectedCashMinor??null,countedCashMinor:close.json.countedCashMinor??null,differenceMinor:close.json.differenceMinor??null};
  t=performance.now();child.kill('SIGTERM');const serverExit=await exit(child);evidence.phases.shutdownServer={durationMs:ms(t),exitCode:serverExit.exitCode,signal:serverExit.signal};
 }finally{if(child.exitCode===null)child.kill('SIGKILL')}

 const verifyDb=new DatabaseSync(bootDbPath,{readOnly:true});
 evidence.postSmokeDatabase={integrityCheck:verifyDb.prepare('PRAGMA integrity_check').get().integrity_check,saleDocuments:count(verifyDb,'sale_documents'),paymentAllocations:count(verifyDb,'payment_allocations'),cashSessions:count(verifyDb,'cash_sessions'),smokeSalePresent:Boolean(verifyDb.prepare('SELECT 1 x FROM sale_documents WHERE ref_id=?').get(evidence.phases.smokeCreateSale.saleRef))};verifyDb.close();
 const p=evidence.phases,restoreCore=p.protectedRestoreDrill.durationMs+p.materializeRestoreToSeparateLocation.durationMs+p.bootServerFromRestoredData.durationMs+p.loginRestoredOperator.durationMs+p.smokeOpenDrawer.durationMs+p.smokeCreateSale.durationMs;
 evidence.rto={definition:'serviceRestoreRtoMs = protected restore drill + separate-location materialization + server boot + restored operator login + drawer open + first successful POS sale. operationalRecoveryRtoMs adds idempotent replay and drawer close. fullValidationWallClockMs includes owner drill script, controlled source setup, backup create/verify, restore, boot, smoke, and shutdown.',serviceRestoreRtoMs:Math.round(restoreCore*1000)/1000,operationalRecoveryRtoMs:Math.round((restoreCore+p.smokeIdempotentSaleReplay.durationMs+p.smokeCloseDrawer.durationMs)*1000)/1000,fullValidationWallClockMs:Date.now()-wallStart};
 evidence.status='pass';
 evidence.findings.push({id:'RTO-MEASUREMENT-SPLIT',severity:'implementation-gap',summary:'Owner script validates restore end-to-end but does not expose separate wall-clock timings for create/verify/restore/boot/POS smoke; validation harness measured those phases externally without modifying frozen implementation.'});
 evidence.findings.push({id:'PRODUCTION-RESTORE-NOT-ACTIVE',severity:'scope',summary:'All restore execution remained scratch/separate-location validation; productionActivationAttempted=false and productionDataTouched=false.'});
 cleanupWorkRoot(evidence);
 out(evidencePath,evidence);
 console.log(JSON.stringify({status:evidence.status,evidencePath,rto:evidence.rto},null,2));
}catch(error){evidence.status='fail';evidence.error=error instanceof Error?error.message:String(error);cleanupWorkRoot(evidence);out(evidencePath,evidence);console.error(error instanceof Error?error.stack:String(error));process.exitCode=1}
