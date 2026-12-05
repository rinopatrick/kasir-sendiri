import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from './authorization.ts';
import { writeAuditEvent } from './audit.ts';
import type { ActorContext, AuditNetworkContext, DeviceType } from './types.ts';

const ENROLLMENT_CODE_DIGITS = 10;
const ENROLLMENT_EXPIRY_MINUTES = 15;
const DEVICE_NAME_MAX_LENGTH = 128;
const REVOCATION_REASON_MAX_LENGTH = 500;
const DEVICE_TYPES: readonly DeviceType[] = ['counter', 'backoffice', 'owner_remote'];
const INVALID_ENROLLMENT_MESSAGE = 'invalid enrollment code';

export interface DeviceEnrollmentInput {
  deviceName: string;
  deviceType: DeviceType;
  locationId: number | null;
}

export interface CreatedDeviceEnrollment {
  enrollmentId: string;
  code: string;
  expiresAt: string;
}

export interface ConsumedDeviceEnrollment {
  deviceId: string;
  deviceSecret: string;
}

interface NormalizedEnrollmentInput {
  deviceName: string;
  deviceType: DeviceType;
  locationId: number | null;
}

interface EnrollmentRow {
  id: string;
  code_hash: string;
  code_salt: string;
  device_name: string;
  device_type: DeviceType;
  location_id: number | null;
  created_by: string;
  expires_at: string;
  used_at: string | null;
}

interface DeviceRow {
  id: string;
  location_id: number | null;
  status: 'active' | 'revoked';
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function withImmediateTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function assertDeviceManageCapability(db: DatabaseSync, actor: ActorContext, locationId: number | null): void {
  const access = requireCapability(db, actor, 'auth.device.manage', { locationId });
  if (!access.allowed) throw new Error('access denied');
}

function validateEnrollmentInput(db: DatabaseSync, input: DeviceEnrollmentInput): NormalizedEnrollmentInput {
  if (typeof input !== 'object' || input === null) throw new TypeError('device enrollment input must be an object');
  const candidate = input as unknown as { deviceName?: unknown; deviceType?: unknown; locationId?: unknown };
  if (typeof candidate.deviceName !== 'string') throw new TypeError('device name must be a string');
  const deviceName = candidate.deviceName.trim();
  if (deviceName.length === 0) throw new TypeError('device name must be non-empty');
  if (deviceName.length > DEVICE_NAME_MAX_LENGTH) throw new TypeError('device name exceeds maximum length');
  if (typeof candidate.deviceType !== 'string' || !DEVICE_TYPES.includes(candidate.deviceType as DeviceType)) {
    throw new TypeError('device type must be counter, backoffice, or owner_remote');
  }
  const deviceType = candidate.deviceType as DeviceType;
  const locationId = candidate.locationId === undefined ? null : candidate.locationId;
  if (locationId !== null && !Number.isInteger(locationId)) throw new TypeError('device locationId must be an integer or null');
  const normalizedLocationId = locationId as number | null;
  if (deviceType === 'counter' && normalizedLocationId === null) {
    throw new TypeError('counter devices must be location-bound');
  }
  if (normalizedLocationId !== null) {
    const location = db.prepare('SELECT 1 AS found FROM locations WHERE id = ?').get(normalizedLocationId) as { found: number } | undefined;
    if (!location) throw new TypeError('device location does not exist');
  }
  return { deviceName, deviceType, locationId: normalizedLocationId };
}

function generateEnrollmentCode(): string {
  let code = '';
  for (let index = 0; index < ENROLLMENT_CODE_DIGITS; index += 1) {
    code += String(randomInt(10));
  }
  return code;
}

export function createDeviceEnrollment(
  db: DatabaseSync,
  actor: ActorContext,
  input: DeviceEnrollmentInput,
  networkContext?: AuditNetworkContext,
): CreatedDeviceEnrollment {
  const normalized = validateEnrollmentInput(db, input);
  assertDeviceManageCapability(db, actor, normalized.locationId);

  const enrollmentId = `enr_${randomUUID()}`;
  const code = generateEnrollmentCode();
  const codeSalt = randomBytes(16).toString('base64url');
  // Canonical enrollment digest encoding: UTF-8 `${salt}:${code}`, lowercase hex SHA-256.
  const codeHash = sha256Hex(`${codeSalt}:${code}`);
  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ENROLLMENT_EXPIRY_MINUTES * 60_000).toISOString();

  return withImmediateTransaction(db, () => {
    db.prepare(`
      INSERT INTO auth_device_enrollments(
        id, code_hash, code_salt, device_name, device_type, location_id, created_by, created_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      enrollmentId,
      codeHash,
      codeSalt,
      normalized.deviceName,
      normalized.deviceType,
      normalized.locationId,
      actor.userId,
      createdAt,
      expiresAt,
    );
    writeAuditEvent(db, {
      // The location column records the enrollment's target location, not the
      // actor device location; administration may happen from anywhere in scope.
      actor: { ...actor, locationId: normalized.locationId },
      action: 'auth.device.enrollment_created',
      objectType: 'auth_device_enrollment',
      objectId: enrollmentId,
      outcome: 'success',
      after: {
        enrollmentId,
        deviceName: normalized.deviceName,
        deviceType: normalized.deviceType,
        locationId: normalized.locationId,
        expiresAt,
      },
      correlationId: enrollmentId,
      networkContext,
    });
    return { enrollmentId, code, expiresAt };
  });
}

function hashEquals(leftHex: string, rightHex: string): boolean {
  const left = Buffer.from(leftHex, 'utf8');
  const right = Buffer.from(rightHex, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

function findEnrollmentsByCode(db: DatabaseSync, code: string): EnrollmentRow[] {
  const rows = db.prepare(`
    SELECT id, code_hash, code_salt, device_name, device_type, location_id, created_by, expires_at, used_at
    FROM auth_device_enrollments
    ORDER BY created_at ASC, id ASC
  `).all() as unknown as EnrollmentRow[];
  return rows.filter((row) => hashEquals(row.code_hash, sha256Hex(`${row.code_salt}:${code}`)));
}

export function consumeDeviceEnrollment(
  db: DatabaseSync,
  code: string,
  options: { networkContext?: AuditNetworkContext } = {},
): ConsumedDeviceEnrollment {
  return withImmediateTransaction(db, () => {
    if (typeof code !== 'string' || !/^[0-9]{10}$/.test(code)) throw new Error(INVALID_ENROLLMENT_MESSAGE);
    const matchingEnrollments = findEnrollmentsByCode(db, code);
    const nowMs = Date.now();
    const validEnrollments = matchingEnrollments.filter((row) => row.used_at === null && Date.parse(row.expires_at) > nowMs);
    if (validEnrollments.length !== 1) {
      throw new Error(INVALID_ENROLLMENT_MESSAGE);
    }
    const enrollment = validEnrollments[0];

    const deviceId = `dev_${randomUUID()}`;
    const deviceSecret = randomBytes(32).toString('base64url');
    const deviceSecretHash = sha256Hex(deviceSecret);
    const nowIso = new Date(nowMs).toISOString();
    db.prepare(`
      INSERT INTO auth_devices(id, name, type, location_id, status, secret_hash, enrolled_by, enrolled_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
    `).run(
      deviceId,
      enrollment.device_name,
      enrollment.device_type,
      enrollment.location_id,
      deviceSecretHash,
      enrollment.created_by,
      nowIso,
    );
    const claim = db.prepare(`
      UPDATE auth_device_enrollments
      SET used_at = ?, created_device_id = ?
      WHERE id = ? AND used_at IS NULL
    `).run(nowIso, deviceId, enrollment.id);
    if (Number(claim.changes) !== 1) throw new Error(INVALID_ENROLLMENT_MESSAGE);

    // Enrollment consumption is the device acting on itself before any session
    // exists: there is no session, credential kind, or auth version to honestly
    // attribute. The canonical audit pipeline derives only the actor id, session,
    // device, location, and remote columns, so the attribution object carries
    // exactly those facts — the enrollee device, the enrollment creator, and the
    // enrollment location — instead of fabricating a session context. Local
    // consumption is never a remote act, so isRemote is false.
    const consumptionActor = {
      userId: enrollment.created_by,
      deviceId,
      locationId: enrollment.location_id,
      isRemote: false,
    } as ActorContext;
    writeAuditEvent(db, {
      actor: consumptionActor,
      action: 'auth.device.enrolled',
      objectType: 'auth_device',
      objectId: deviceId,
      outcome: 'success',
      after: {
        deviceId,
        enrollmentId: enrollment.id,
        deviceName: enrollment.device_name,
        deviceType: enrollment.device_type,
        locationId: enrollment.location_id,
        enrolledBy: enrollment.created_by,
      },
      correlationId: enrollment.id,
      networkContext: options.networkContext,
    });
    return { deviceId, deviceSecret };
  });
}

export function revokeDevice(db: DatabaseSync, actor: ActorContext, deviceId: string, reason: string): void {
  if (typeof deviceId !== 'string' || deviceId.trim().length === 0) throw new TypeError('device id must be non-empty');
  if (typeof reason !== 'string' || reason.trim().length === 0) throw new TypeError('device revocation reason must be non-empty');
  const normalizedDeviceId = deviceId.trim();
  const normalizedReason = reason.trim();
  if (normalizedReason.length > REVOCATION_REASON_MAX_LENGTH) throw new TypeError('device revocation reason exceeds maximum length');
  const device = db.prepare('SELECT id, location_id, status FROM auth_devices WHERE id = ?')
    .get(normalizedDeviceId) as DeviceRow | undefined;
  if (!device) throw new Error('device not found');

  assertDeviceManageCapability(db, actor, device.location_id);
  // Authorized repeat revocation is an explicit idempotent no-op: no duplicate audit or state rewrite.
  if (device.status === 'revoked') return;

  withImmediateTransaction(db, () => {
    const current = db.prepare('SELECT id, location_id, status FROM auth_devices WHERE id = ?')
      .get(normalizedDeviceId) as DeviceRow | undefined;
    if (!current) throw new Error('device not found');
    if (current.status === 'revoked') return;

    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE auth_devices
      SET status = 'revoked', revoked_at = ?, revocation_reason = ?
      WHERE id = ? AND status = 'active'
    `).run(nowIso, normalizedReason, normalizedDeviceId);
    db.prepare(`
      UPDATE auth_sessions
      SET revoked_at = ?, revocation_reason = 'device-revoked'
      WHERE device_id = ? AND revoked_at IS NULL
    `).run(nowIso, normalizedDeviceId);

    writeAuditEvent(db, {
      // The location column records the revoked device's location, consistent
      // with enrollment attribution, not necessarily the actor device location.
      actor: { ...actor, locationId: current.location_id },
      action: 'auth.device.revoked',
      objectType: 'auth_device',
      objectId: normalizedDeviceId,
      outcome: 'success',
      reason: normalizedReason,
      before: { status: 'active' },
      after: { status: 'revoked', revocationReason: normalizedReason, sessionRevocationReason: 'device-revoked' },
    });
  });
}
