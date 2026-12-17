import { DatabaseSync } from 'node:sqlite'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyMigrations } from '../../src/db/schema.ts'
import { openDurableKasirDatabase } from '../../src/db/durability.ts'
import { exactMoneyArtifactHashManifest } from '../../src/db/exact-money-trust-anchor.ts'
import { postAdjust, postPurchase } from '../../src/posting.ts'
import { inventoryValuationReconciliation } from '../../src/accounting/read-models.ts'
import { createEd25519Signer, ed25519PublicKeyFingerprint, verifyEd25519Payload } from '../../src/backup/signing.ts'
import { postingActorContext } from '../../tests/helpers/posting-actor-context.ts'
import { testActor } from '../../tests/helpers/posting-actor.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = path.dirname(fileURLToPath(import.meta.url))
const T0 = '2026-02-01T00:00:00.000Z'

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function lineRefs(relativePath, patterns) {
  const lines = readFileSync(path.join(root, relativePath), 'utf8').split(/\r?\n/)
  const out = {}
  for (const [key, pattern] of Object.entries(patterns)) {
    out[key] = lines.flatMap((line, index) => pattern.test(line) ? [index + 1] : [])
  }
  return out
}

function seedBusinessDb() {
  const db = new DatabaseSync(':memory:')
  applyMigrations(db)
  db.exec("INSERT INTO locations(id,name,code) VALUES (1,'utama','UTM'),(2,'cabang','CBG')")
  db.exec("INSERT INTO items(id,sku,name,price) VALUES (1,'R21-ITEM','round21 item',12000)")
  return db
}

function insertMovement(db, row) {
  db.prepare(`INSERT INTO movements(type,item_id,qty,from_loc,to_loc,ref_id,created_at,device_id,idempotency_key,unit_cost,actor_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    row.type, 1, row.qty, row.fromLoc ?? null, row.toLoc ?? null, row.refId, row.createdAt,
    'probe-device', row.key, row.unitCost ?? null, 'probe-actor',
  )
}

function movementRows(db) {
  return db.prepare('SELECT id,type,qty,unit_cost,created_at FROM movements ORDER BY id').all()
}

function qtySum(rows) {
  return rows.reduce((sum, row) => sum + Number(row.qty), 0)
}

function costed(rows) {
  const valued = rows.filter((row) => row.unit_cost !== null)
  const costedQty = qtySum(valued)
  const costSum = valued.reduce((sum, row) => sum + Number(row.qty) * Number(row.unit_cost), 0)
  return { costedQty, costSum, movingAverageCost: costedQty === 0 ? null : costSum / costedQty }
}

function boundaryProbe() {
  const db = seedBusinessDb()
  insertMovement(db, { type: 'purchase', qty: 10, toLoc: 1, refId: 'r21-pre-purchase', createdAt: '2026-01-10T10:00:00.000Z', key: 'r21-purchase', unitCost: 8000 })
  const preCopyHighwaterId = Number(db.prepare('SELECT MAX(id) id FROM movements').get().id)
  insertMovement(db, { type: 'sale', qty: -4, fromLoc: 1, refId: 'r21-backdated-sale', createdAt: '2026-01-31T23:59:59.000Z', key: 'r21-backdated', unitCost: 8000 })
  insertMovement(db, { type: 'sale', qty: -2, fromLoc: 1, refId: 'r21-post-sale', createdAt: '2026-02-03T10:00:00.000Z', key: 'r21-post', unitCost: 8000 })
  const rows = movementRows(db)
  const preT0 = rows.filter((row) => row.created_at < T0)
  const postT0 = rows.filter((row) => row.created_at >= T0)
  const lowWatermarkRows = rows.filter((row) => row.id <= preCopyHighwaterId)
  const deltaRows = rows.filter((row) => row.id > preCopyHighwaterId)
  const oracleQty = qtySum(rows)
  const freezeBaselineQty = qtySum(preT0)
  const timestampOnlyQty = freezeBaselineQty + qtySum(postT0)
  const idDeltaDoubleCountQty = freezeBaselineQty + qtySum(deltaRows)
  const lowWatermarkGapQty = qtySum(lowWatermarkRows) + qtySum(postT0)
  let updateBlocked = false
  try { db.prepare('UPDATE movements SET qty = 0 WHERE id = 1').run() } catch (error) { updateBlocked = /immutable/i.test(String(error?.message ?? error)) }
  let deleteBlocked = false
  try { db.prepare('DELETE FROM movements WHERE id = 1').run() } catch (error) { deleteBlocked = /immutable/i.test(String(error?.message ?? error)) }

  const malformedDb = seedBusinessDb()
  const malformedResults = []
  for (const [label, createdAt] of [
    ['nonIsoText', 'not-a-date'],
    ['farFuture', '9999-12-31T23:59:59.000Z'],
    ['unixEpoch', '1970-01-01T00:00:00.000Z'],
  ]) {
    try {
      insertMovement(malformedDb, { type: 'purchase', qty: 1, toLoc: 1, refId: `r21-${label}`, createdAt, key: `r21-${label}`, unitCost: 1 })
      malformedResults.push({ label, createdAt, accepted: true })
    } catch (error) {
      malformedResults.push({ label, createdAt, accepted: false, error: String(error?.message ?? error) })
    }
  }

  const result = {
    cutoff: T0,
    preCopyHighwaterId,
    rows: rows.map((row) => ({ id: Number(row.id), type: row.type, qty: Number(row.qty), createdAt: row.created_at, unitCost: row.unit_cost === null ? null : Number(row.unit_cost) })),
    immutableTriggers: { updateBlocked, deleteBlocked },
    malformedTimestampInserts: malformedResults,
    oracleFinalQty: oracleQty,
    freezeBaselineQty,
    copiedPostCutoffQty: qtySum(postT0),
    interpretations: {
      timestampOnlyFreezeBaseline: {
        finalQty: timestampOnlyQty,
        equalsOracle: timestampOnlyQty === oracleQty,
        hiddenTransactionalDetailQty: -4,
        note: 'aggregate accidentally matches, but the backdated sale is compressed into opening baseline rather than migrated as a transaction',
      },
      idDeltaPlusTimestampBaseline: {
        finalQty: idDeltaDoubleCountQty,
        equalsOracle: idDeltaDoubleCountQty === oracleQty,
        deltaVsOracle: idDeltaDoubleCountQty - oracleQty,
        note: 'the backdated row is inside both the baseline and the id-highwater delta',
      },
      lowWatermarkBaselinePlusTimestampDelta: {
        finalQty: lowWatermarkGapQty,
        equalsOracle: lowWatermarkGapQty === oracleQty,
        deltaVsOracle: lowWatermarkGapQty - oracleQty,
        note: 'the backdated row inserted after the low watermark is in neither baseline nor timestamp-selected exact delta',
      },
    },
  }
  db.close()
  malformedDb.close()
  return result
}

function baselineForgeryProbe() {
  const db = seedBusinessDb()
  const actor = testActor(['inventory.purchase.create', 'inventory.adjust.create'], { id: 'r21-inventory-user', deviceId: 'r21-device', sessionId: 'r21-session' })
  const actorContext = postingActorContext(db, actor, 1)
  const policy = { allowNegativeStock: false }
  const post = (qty, unitCost, key) => postPurchase(db, {
    itemId: 1, locationId: 1, qty, unitCost, actor, actorContext,
    settlement: { kind: 'paid_now', channelCode: 'cash' }, deviceId: actor.deviceId, idempotencyKey: key,
  }, )
  post(10, 8000, 'r21-opening-purchase')
  const beforeRows = movementRows(db)
  const before = costed(beforeRows)
  postAdjust(db, {
    itemId: 1, locationId: 1, qty: 10, unitCost: 20000, actor, actorContext,
    deviceId: actor.deviceId, idempotencyKey: 'r21-adjust-in', note: 'probe positive revaluation',
  }, policy)
  postAdjust(db, {
    itemId: 1, locationId: 1, qty: -10, actor, actorContext,
    deviceId: actor.deviceId, idempotencyKey: 'r21-adjust-out', note: 'probe negative reversal-shaped adjustment',
  }, policy)
  const afterRows = movementRows(db)
  const after = costed(afterRows)
  const reconciliation = inventoryValuationReconciliation(db, actorContext, { locationId: 1 })
  const result = {
    sequence: [
      'purchase 10 @ 8000 through production postPurchase',
      'positive adjust 10 @ 20000 through production postAdjust',
      'negative adjust 10 through production postAdjust, which prices removal at then-current moving average',
    ],
    before: { rows: beforeRows.length, stockQty: qtySum(beforeRows), ...before },
    after: { rows: afterRows.length, stockQty: qtySum(afterRows), ...after },
    quantityDelta: qtySum(afterRows) - qtySum(beforeRows),
    inventoryValueDelta: after.costSum - before.costSum,
    movingAverageCostDelta: after.movingAverageCost - before.movingAverageCost,
    rows: afterRows.map((row) => ({ id: Number(row.id), type: row.type, qty: Number(row.qty), unitCost: row.unit_cost === null ? null : Number(row.unit_cost), createdAt: row.created_at })),
    invariantObserved: {
      stockQtyEqualsCostedQtyAfter: qtySum(afterRows) === after.costedQty,
      oneSidedUnvaluedStockGuardWouldPass: !(qtySum(afterRows) - after.costedQty > 0),
    },
    existingInventoryJournalReconciliation: {
      status: reconciliation.status,
      rows: reconciliation.rows.map((row) => ({
        itemId: row.itemId,
        locationId: row.locationId,
        quantity: row.quantity,
        movementValuationMinor: row.movementValuationMinor,
        journalBalanceMinor: row.journalBalanceMinor,
        differenceMinor: row.differenceMinor,
        status: row.status,
      })),
      unexplainedRowCount: reconciliation.totals.unexplainedRowCount,
    },
  }
  db.close()
  return result
}

function archiveReadOnlyProbe() {
  const dir = mkdtempSync(path.join(tmpdir(), 'kasir-r21-archive-'))

  const rollbackPath = path.join(dir, 'rollback-archive-candidate.sqlite')
  const raw = new DatabaseSync(rollbackPath)
  raw.exec('CREATE TABLE evidence(id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
  raw.prepare('INSERT INTO evidence(body) VALUES (?)').run('sealed')
  raw.close()
  const rollbackBeforeHash = sha256File(rollbackPath)

  let readOnlyWriteRejected = false
  const readOnly = new DatabaseSync(rollbackPath, { readOnly: true })
  try { readOnly.prepare('INSERT INTO evidence(body) VALUES (?)').run('mutation') } catch (error) { readOnlyWriteRejected = /readonly|read-only|attempt to write/i.test(String(error?.message ?? error)) }
  readOnly.close()
  const afterReadOnlyHash = sha256File(rollbackPath)

  const rollbackHandle = openDurableKasirDatabase(rollbackPath)
  rollbackHandle.close()
  const rollbackAfterDurableHash = sha256File(rollbackPath)
  const rollbackSidecarPath = `${rollbackPath}.process-lock.sqlite`

  const walPath = path.join(dir, 'production-shaped-wal-archive.sqlite')
  const seedHandle = openDurableKasirDatabase(walPath)
  seedHandle.db.exec('CREATE TABLE evidence(id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
  seedHandle.db.prepare('INSERT INTO evidence(body) VALUES (?)').run('sealed')
  seedHandle.close()
  const walSealedHash = sha256File(walPath)

  const noopHandle = openDurableKasirDatabase(walPath)
  noopHandle.close()
  const walAfterNoopHash = sha256File(walPath)

  const writableHandle = openDurableKasirDatabase(walPath)
  let logicalWriteAccepted = false
  try {
    writableHandle.db.prepare('INSERT INTO evidence(body) VALUES (?)').run('post-seal mutation')
    logicalWriteAccepted = true
  } catch {
    logicalWriteAccepted = false
  }
  writableHandle.close()
  const walAfterWriteHash = sha256File(walPath)
  const walSidecarPath = `${walPath}.process-lock.sqlite`

  const result = {
    sqliteReadOnlyControl: { writeRejected: readOnlyWriteRejected, hashUnchanged: afterReadOnlyHash === rollbackBeforeHash },
    rollbackJournalCandidateWithoutLogicalWrites: {
      beforeHash: rollbackBeforeHash,
      afterHash: rollbackAfterDurableHash,
      hashChanged: rollbackAfterDurableHash !== rollbackBeforeHash,
      processLockSidecarCreated: existsSync(rollbackSidecarPath),
      interpretation: 'converting a rollback-journal database to WAL is itself a byte-level write',
    },
    productionShapedWalCandidate: {
      sealedHash: walSealedHash,
      afterNoopOpenHash: walAfterNoopHash,
      noopMainFileHashChanged: walAfterNoopHash !== walSealedHash,
      logicalWriteAccepted,
      afterLogicalWriteHash: walAfterWriteHash,
      logicalWriteChangedHash: walAfterWriteHash !== walSealedHash,
      processLockSidecarCreated: existsSync(walSidecarPath),
      interpretation: 'an already-WAL archive may survive a no-op open byte-identically, but the production opener still creates a lock sidecar and exposes a writable handle',
    },
  }
  rmSync(dir, { recursive: true, force: true })
  return result
}

function manifestProbe() {
  const keys = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  const signer = createEd25519Signer({ privateKeyPem: keys.privateKey, keyEpochId: 'r21-signing-epoch' })
  const falseButSignedManifest = {
    formatVersion: 1,
    cutoff: T0,
    selectionPredicate: 'created_at >= cutoff',
    claims: {
      baselineEquationReconciles: true,
      selectedPlusArchivedEqualsSource: true,
      noOverlap: true,
    },
    actualProbeContradiction: {
      baselineQty: 10,
      recomputedQty: 6,
      copiedQty: -6,
      equationHolds: false,
    },
  }
  const signature = signer.signPayload(falseButSignedManifest)
  const validSignatureOverFalseSemanticClaim = verifyEd25519Payload(falseButSignedManifest, signature, keys.publicKey)
  const tamperedManifest = { ...falseButSignedManifest, selectionPredicate: 'created_at > cutoff' }
  const tamperedSignatureStillValid = verifyEd25519Payload(tamperedManifest, signature, keys.publicKey)
  const hash = 'a'.repeat(64)
  const productionManifest = exactMoneyArtifactHashManifest({ archive: { path: 'E:/production/archive.sqlite', sha256: hash } })
  const rehearsalManifest = exactMoneyArtifactHashManifest({ archive: { path: 'C:/temp/rehearsal/archive.sqlite', sha256: hash } })
  return {
    keyFingerprint: ed25519PublicKeyFingerprint(keys.publicKey),
    validSignatureOverFalseSemanticClaim,
    tamperedSignatureStillValid,
    interpretation: 'Ed25519 detects byte tampering after signing, but it cannot know whether the signed selection/baseline claims are semantically true',
    artifactHashManifestPathIndependence: {
      productionManifest,
      rehearsalManifest,
      identical: JSON.stringify(productionManifest) === JSON.stringify(rehearsalManifest),
    },
  }
}

import { readdirSync } from 'node:fs'
function staticFederationScan() {
  const matches = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.tsx?$/.test(entry.name) && /sourceBoundary|federated exact|archive projection/.test(readFileSync(full, 'utf8'))) matches.push(path.relative(root, full))
    }
  }
  walk(path.join(root, 'src'))
  return { sourceBoundaryImplementationFiles: matches, implementationAbsent: matches.length === 0 }
}

const refs = {
  schema: lineRefs('src/db/schema.ts', {
    saleDocumentsCreatedAt: /CREATE TABLE sale_documents|created_at TEXT NOT NULL DEFAULT/,
    immutableMovements: /movements_no_update|movements_no_delete/,
  }),
  posting: lineRefs('src/posting.ts', {
    positiveAdjustCost: /positive adjust requires unitCost/,
    negativeAdjustAverage: /unitCost = averageCost/,
    legacyOneSidedCostGuard: /compareExactDecimal\(stockQty, costedQty\) > 0/,
    exactOneSidedCostGuard: /stockUnits - costedQtyUnits > 0n/,
  }),
  rehearsal: lineRefs('src/db/exact-money-rehearsal.ts', {
    movementCreatedAtCopied: /sqliteInput\(row\.created_at\)/,
    fullMovementScan: /SELECT \* FROM movements ORDER BY id/,
  }),
  reports: lineRefs('src/accounting/read-models.ts', {
    glOpeningBeforeFrom: /financialLines\(db, \{ locationId, before: filter\.from/,
    inventoryAllMovements: /SELECT item_id, qty, from_loc, to_loc FROM movements/,
  }),
  stockCard: lineRefs('src/read-models.ts', {
    arbitraryRangeStockCard: /getStockCard\(db: DatabaseSync/,
  }),
  durability: lineRefs('src/db/durability.ts', {
    writableOpen: /new DatabaseSync\(dbPath\)/,
    walWritePragma: /PRAGMA journal_mode=WAL/,
  }),
  trustAnchor: lineRefs('src/db/exact-money-trust-anchor.ts', {
    artifactBasename: /basename\(reference\.path\)/,
    verifiesSignatureOnlyAfterPayloadBuilt: /verifyEd25519Payload\(unsignedPayload/,
  }),
  productionMigration: lineRefs('src/db/exact-money-production-migration.ts', {
    trustedFingerprintCliInput: /--trusted-evidence-signing-key-fingerprint/,
  }),
}

const evidence = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: process.platform,
  probe: 'adversarial-round21 archive-cutoff executable evidence',
  boundaryManipulation: boundaryProbe(),
  openingBaselineForgery: baselineForgeryProbe(),
  archiveReadOnlyEnforcement: archiveReadOnlyProbe(),
  federatedReportSurface: staticFederationScan(),
  signedBoundaryManifest: manifestProbe(),
  sourceLineRefs: refs,
}

mkdirSync(outDir, { recursive: true })
writeFileSync(path.join(outDir, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`)
console.log(JSON.stringify(evidence, null, 2))
