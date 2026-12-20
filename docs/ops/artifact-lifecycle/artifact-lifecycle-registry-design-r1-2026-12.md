# Artifact lifecycle registry R1 design candidate — 2026-12

**Authority state: PARTIAL-DESIGN-CANDIDATE.** This document and its sibling machine artifacts are design candidates for gate `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE`. They do not amend `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, do not close ADV-06, do not change owner rows, do not authorize implementation, and do not permit production GO. Registry rows remain `STILL_BLOCKED` unless and until the authoritative registry amendment path ratifies a later exact artifact.

## 1. Canonical bytes and authoritative extraction

Machine artifacts are canonical JSON: UTF-8, minified, object keys sorted by UTF-16 code units, no JSON numeric values anywhere, and no trailing newline. Decimal integers are canonical decimal strings. `outputDigest` is lowercase hex SHA-256 over canonical bytes of the same object with the root `outputDigest` field omitted.

Because this checkout has `core.autocrlf=true`, working-tree bytes are not authority. Execute-committed-bytes reproduction must use `git show <commit>:<path>` / git blob bytes, never working-tree bytes. The strict reproduction procedure is:

1. Read this Markdown file from the committed git blob.
2. Extract the single fenced `python` block in section 7. Extraction is invalid if the count is not exactly one.
3. Read the positive registry JSON, validation bundle JSON, and amendment draft JSON from the same commit's git blobs.
4. Run `python validator.py positive.json validation-bundle.json amendment-draft.json` with stdout captured as raw bytes.
5. Compare stdout byte-for-byte with the committed `artifact-lifecycle-validation-transcript-r1.json` blob bytes.

## 2. Inputs and fixed pins

| input | path | git blob object | sha256(blob bytes) |
|---|---|---|---|
| registry v1 | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `315b948c369963a1031315e9dd6c6f71a8542998` | `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433` |
| artifact-CAS retention contract | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `d32876bc8466e3ec1396fb9b3be303059d41f6af` | `d0f9b4e4a2139c87cc85e1c46075eabd3e0892e3d67a5eae4ec0e8eece948a92` |
| ADV-06 review row | `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` | prose input only | not a machine schema input |

The registry artifact universe is exactly the 72 `artifactRowModel.rows` entries in pinned registry v1. No lane dispatch context or test-contract context row is silently included.

## 3. Lifecycle state machine

Machine file content is embedded in the positive registry object under `lifecycleStateMachine`; schema `artifact-lifecycle-state-machine.v1`. Closed states: `REGISTERED`, `PRODUCED`, `SEALED`, `VERIFIED`, `AVAILABLE`, `ACTIVELY_REFERENCED`, `SUPERSEDED`, `RETENTION_ONLY`, `DESTRUCTION_ELIGIBLE`, `DESTRUCTION_APPROVED`, `QUARANTINED`, `DESTROYED`, `WITHDRAWN`. `REGISTERED` is the only initial state. `DESTROYED` and `WITHDRAWN` are the only terminal states. Every nonterminal state has at least one outgoing transition; every state has exactly one disposition value (`INITIAL`, `NONTERMINAL`, or `TERMINAL`); terminal states have no outgoing transitions; unlisted `(from,event)` pairs are illegal fail-closed. `REGISTERED` explicitly does not assert that production bytes exist.

The destruction path is gated by MIN-R/MAX-R evaluation, dependency resolution, scan completion, legal-hold absence/release, owner approval, witness evidence, propagation to known copies/keys, and destruction evidence. Quarantine is nonterminal because incident disposition may either reproduce a replacement generation or approve incident destruction; neither path silently repairs bytes in place.

## 4. Retention taxonomy

Machine content is embedded under `retentionTaxonomy`; schema `artifact-retention-class-taxonomy.v1`. The taxonomy separates MIN-R, MAX-R, and legal-hold overlay. Owner-open durations are explicit tagged-absent values, not silent defaults. Legal hold references the artifact-CAS machine `artifact-cas-legal-hold-lifecycle.v1` and blocks destruction, alteration, crypto-erasure, key destruction with crypto-erase effect, media disposal, relocation that removes copies, and derived-copy cleanup. Release makes overdue destruction immediately due unless a valid written owner deviation exists.

Every one of the 72 registry artifact rows maps to exactly one retention class in the positive object. The mapping is a design candidate derived from the artifact-CAS family matrix: boundary/copyforward/exact-federation proofs use `RC-F-BND-SIGNED-TRUST-ANCHOR`; EM6 internals use `RC-F-EM6-EVIDENCE-PACKAGE`; operator/migration chain evidence uses `RC-F-XM-OPERATOR-EVIDENCE`; projection generation uses `RC-F-PROJ-DERIVABLE-GENERATION`; signing/custody/envelope artifacts use `RC-F-TRC-PUBLIC-CUSTODY`; rehearsal/operational evidence uses `RC-F-OPS-REHEARSAL-EVIDENCE`.

## 5. Dependency-order rank

Machine content is embedded under `dependencyOrder`; schema `artifact-dependency-order.v1`. Edges are directed predecessor→successor candidate dependencies over the exact 72-artifact universe. Rank derivation is exact: artifacts with no predecessors have rank `0`; every other rank is `1 + max(rank(predecessor))`. The topological order is Kahn's algorithm with the zero-indegree queue sorted ascending by UTF-16 artifact schema. A cycle, unknown endpoint, duplicate edge, self-edge, rank mismatch, or topological-order mismatch is fail-closed.

The graph is a conservative design candidate, not a claim that all upstream semantic producer/consumer gaps are closed. Disconnected artifacts retain rank `0`; that is explicit machine semantics, not evidence of independence maturity.

## 6. Positive object and amendment draft

Positive object: `docs/ops/artifact-lifecycle/artifact-lifecycle-registry-positive-r1.json`, SHA-256 `93d91692d00f412cef93645a703e73e1b28af9543d8964cf220ca27bb046504b`, byte length `98094`.

Amendment draft: `docs/ops/artifact-lifecycle-registry-amendment-draft-r1-2026-12.json`. It follows amendment discipline by naming the pinned target registry blob, exact non-authoritative operation, every one of the 72 row effects, all added paths, and explicit `ownerRowsDisposition=UNTOUCHED`, `registryRowsDisposition=STILL_BLOCKED`, `implementationAuthorization=NONE`, and `productionGo=NONE`. It is a candidate input to the registry amendment process, not an amendment in force.

## 7. Embedded executable validator

The validator below is the only embedded validator. It validates canonical bytes recursively, exact nested field sets, tagged presence shapes, decimal-string formats, state-machine closure/totality, retention taxonomy consistency, dependency acyclicity/rank/topological order, total 72-row mapping, amendment row parity, non-authority fields, and output digests. The validation bundle is external adversarial fixtures; every mutation must produce its expected fail-closed token.

```python
import sys,json,hashlib,re

EXPECTED_STATES=['REGISTERED', 'PRODUCED', 'SEALED', 'VERIFIED', 'AVAILABLE', 'ACTIVELY_REFERENCED', 'SUPERSEDED', 'RETENTION_ONLY', 'DESTRUCTION_ELIGIBLE', 'DESTRUCTION_APPROVED', 'QUARANTINED', 'DESTROYED', 'WITHDRAWN']
EXPECTED_TRANSITIONS=[('ACTIVELY_REFERENCED', 'ALL_REFERENCES_CLOSED_WITHOUT_SUCCESSOR', 'RETENTION_ONLY'), ('ACTIVELY_REFERENCED', 'ALL_REFERENCES_CLOSED_WITH_SUCCESSOR', 'SUPERSEDED'), ('AVAILABLE', 'DOWNSTREAM_REFERENCE_COMMITTED', 'ACTIVELY_REFERENCED'), ('AVAILABLE', 'REFERENCE_WINDOW_EXPIRED', 'RETENTION_ONLY'), ('DESTRUCTION_APPROVED', 'DESTRUCTION_EVIDENCE_COMMITTED', 'DESTROYED'), ('DESTRUCTION_APPROVED', 'DESTRUCTION_EVIDENCE_FAILURE', 'QUARANTINED'), ('DESTRUCTION_ELIGIBLE', 'DESTRUCTION_APPROVAL_COMMITTED', 'DESTRUCTION_APPROVED'), ('DESTRUCTION_ELIGIBLE', 'DESTRUCTION_REEVALUATION_BLOCKED', 'RETENTION_ONLY'), ('PRODUCED', 'INTEGRITY_FAILURE_DETECTED', 'QUARANTINED'), ('PRODUCED', 'SEAL_COMMITTED', 'SEALED'), ('QUARANTINED', 'INCIDENT_DESTRUCTION_APPROVED', 'DESTRUCTION_APPROVED'), ('QUARANTINED', 'INCIDENT_REPRODUCTION_COMMITTED', 'PRODUCED'), ('REGISTERED', 'ARTIFACT_PRODUCED', 'PRODUCED'), ('REGISTERED', 'REGISTRY_WITHDRAWN', 'WITHDRAWN'), ('RETENTION_ONLY', 'DESTRUCTION_ELIGIBILITY_PASS', 'DESTRUCTION_ELIGIBLE'), ('RETENTION_ONLY', 'DESTRUCTION_REEVALUATION_BLOCKED', 'RETENTION_ONLY'), ('SEALED', 'VERIFICATION_FAILURE_DETECTED', 'QUARANTINED'), ('SEALED', 'VERIFICATION_PASS_COMMITTED', 'VERIFIED'), ('SUPERSEDED', 'MIN_RETENTION_SATISFIED', 'RETENTION_ONLY'), ('VERIFIED', 'AVAILABILITY_QUORUM_FAIL', 'QUARANTINED'), ('VERIFIED', 'AVAILABILITY_QUORUM_PASS', 'AVAILABLE')]
EXPECTED_GUARDS=['G-ALL-REFERENCES-CLOSED-NO-SUCCESSOR', 'G-ALL-REFERENCES-CLOSED-SUCCESSOR', 'G-AVAILABILITY-QUORUM-FAIL', 'G-AVAILABILITY-QUORUM-PASS', 'G-CANONICAL-SCHEMA-VALID', 'G-DESTRUCTION-APPROVAL-COMMITTED', 'G-DESTRUCTION-BLOCKED-REEVALUATION', 'G-DESTRUCTION-ELIGIBILITY-PASS', 'G-DESTRUCTION-EVIDENCE-COMMITTED', 'G-DESTRUCTION-EVIDENCE-FAILURE', 'G-DOWNSTREAM-REFERENCE-COMMITTED', 'G-INCIDENT-DESTRUCTION-APPROVED', 'G-INCIDENT-REPRODUCTION-COMMITTED', 'G-INTEGRITY-FAILURE', 'G-MIN-RETENTION-SATISFIED', 'G-REFERENCE-WINDOW-EXPIRED', 'G-REGISTRY-WITHDRAWAL-AUTHORIZED', 'G-SEAL-COMMITTED', 'G-VERIFICATION-PASS']
EXPECTED_CLASSES=['RC-C-CTL-WORKSPACE-DIAGNOSTIC', 'RC-F-BKP-PROTECTED-BACKUP', 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'RC-F-DB-MIGRATION-PAIR', 'RC-F-EM6-EVIDENCE-PACKAGE', 'RC-F-OPS-REHEARSAL-EVIDENCE', 'RC-F-PROJ-DERIVABLE-GENERATION', 'RC-F-TRC-PUBLIC-CUSTODY', 'RC-F-XM-OPERATOR-EVIDENCE']
EXPECTED_ARTIFACTS=['archive-cutoff-archive-seal.v1', 'archive-cutoff-boundary-manifest.v1', 'archive-cutoff-canonicalization-suite.v1', 'archive-cutoff-fraud-closure-registry.v1', 'archive-cutoff-freeze-reconciliation.v1', 'archive-cutoff-key-idempotency-registry.v1', 'archive-cutoff-partition-closure-registry.v1', 'archive-cutoff-schema-descriptor.v1', 'archive-cutoff-tail-measurement.v1', 'archive-cutoff-timezone-compilation.v1', 'archive-cutoff-trust-bundle.v1', 'archive-cutover-closure-attestation.v1', 'bridge-production-evidence.v1', 'bridge-readiness-evidence.v1', 'copyforward-archive-only-complement-keys.v1', 'copyforward-archive-only-complement.v1', 'copyforward-attachment-manifest.v1', 'copyforward-baseline-artifact.v1', 'copyforward-baseline-input-boundary-proof.v1', 'copyforward-baseline-membership-oracle-manifest.v1', 'copyforward-baseline-membership-oracle-rows.v1', 'copyforward-closure-plan.v1', 'copyforward-control-export.v1', 'copyforward-control-plane-predrop-digest.v1', 'copyforward-copy-plan.v1', 'copyforward-dependency-graph.v1', 'copyforward-effect-algebra.v1', 'copyforward-finalization-journal.v1', 'copyforward-idempotency-registry.v1', 'copyforward-key-highwater-manifest.v1', 'copyforward-logical-lineage-companion.v1', 'copyforward-movement-ordering-proof.v1', 'copyforward-movement-ordinal-manifest.v1', 'copyforward-movement-ordinal-rows.v1', 'copyforward-mutable-selective-matrix.v1', 'copyforward-partition-verifier.v1', 'copyforward-resolver-inventory.v1', 'copyforward-row-partition-manifest.v1', 'copyforward-row-partition-rows.v1', 'copyforward-scale-profile.v1', 'copyforward-schema-inventory.v1', 'copyforward-sealed-target-evidence-manifest.v1', 'copyforward-selection-matrix.v1', 'em10-retirement-evidence.v1', 'em6-conversion-spec/v1', 'em6-evidence-manifest.v1', 'em6-execution-contract/v1', 'em6-input-inventory/v1', 'em6-input-inventory/v2', 'em7-accepted-report.v1', 'exact-federation-activation.v1', 'exact-federation-artifact-envelope.v1', 'exact-federation-first-write-proof.v1', 'exact-federation-migration-authorization.v1', 'exact-federation-migration-input.v1', 'exact-federation-migration-report.v1', 'exact-federation-oracle-report.v1', 'exact-federation-writepath-registry.v1', 'federated-projection-manifest.v1', 'federated-report-coverage-evidence.v1', 'kasir-sendiri.artifact-custody-event.v1', 'kasir-sendiri.signing-key-ceremony-transcript.v1', 'kasir-sendiri.signing-key-custody-catalog.v1', 'kasir-sendiri.signing-trust-verification-report.v1', 'movement-cost-reconstruction-proof.v1', 'movement_cost_owner_corrections', 'report-constraint-proof.v1', 'ws04-rehearsal-deviation-log.v1', 'ws04-rehearsal-run-manifest.v1', 'ws04-report-oracle-reconciliation.v1', 'xg-closure-evidence-bundle.v1', 'xg-closure-matrix.v1']
EXPECTED_RETENTION_MAP={'archive-cutoff-archive-seal.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-boundary-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-canonicalization-suite.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-fraud-closure-registry.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-freeze-reconciliation.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-key-idempotency-registry.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-partition-closure-registry.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-schema-descriptor.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-tail-measurement.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-timezone-compilation.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutoff-trust-bundle.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'archive-cutover-closure-attestation.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'bridge-production-evidence.v1': 'RC-F-OPS-REHEARSAL-EVIDENCE', 'bridge-readiness-evidence.v1': 'RC-F-OPS-REHEARSAL-EVIDENCE', 'copyforward-archive-only-complement-keys.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-archive-only-complement.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-attachment-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-baseline-artifact.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-baseline-input-boundary-proof.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-baseline-membership-oracle-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-baseline-membership-oracle-rows.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-closure-plan.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-control-export.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-control-plane-predrop-digest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-copy-plan.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-dependency-graph.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-effect-algebra.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-finalization-journal.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-idempotency-registry.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-key-highwater-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-logical-lineage-companion.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-movement-ordering-proof.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-movement-ordinal-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-movement-ordinal-rows.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-mutable-selective-matrix.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-partition-verifier.v1': 'RC-F-EM6-EVIDENCE-PACKAGE', 'copyforward-resolver-inventory.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-row-partition-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-row-partition-rows.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-scale-profile.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-schema-inventory.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-sealed-target-evidence-manifest.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'copyforward-selection-matrix.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'em10-retirement-evidence.v1': 'RC-F-XM-OPERATOR-EVIDENCE', 'em6-conversion-spec/v1': 'RC-F-EM6-EVIDENCE-PACKAGE', 'em6-evidence-manifest.v1': 'RC-F-EM6-EVIDENCE-PACKAGE', 'em6-execution-contract/v1': 'RC-F-EM6-EVIDENCE-PACKAGE', 'em6-input-inventory/v1': 'RC-F-EM6-EVIDENCE-PACKAGE', 'em6-input-inventory/v2': 'RC-F-EM6-EVIDENCE-PACKAGE', 'em7-accepted-report.v1': 'RC-F-XM-OPERATOR-EVIDENCE', 'exact-federation-activation.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'exact-federation-artifact-envelope.v1': 'RC-F-TRC-PUBLIC-CUSTODY', 'exact-federation-first-write-proof.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'exact-federation-migration-authorization.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'exact-federation-migration-input.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'exact-federation-migration-report.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'exact-federation-oracle-report.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'exact-federation-writepath-registry.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'federated-projection-manifest.v1': 'RC-F-PROJ-DERIVABLE-GENERATION', 'federated-report-coverage-evidence.v1': 'RC-F-OPS-REHEARSAL-EVIDENCE', 'kasir-sendiri.artifact-custody-event.v1': 'RC-F-TRC-PUBLIC-CUSTODY', 'kasir-sendiri.signing-key-ceremony-transcript.v1': 'RC-F-TRC-PUBLIC-CUSTODY', 'kasir-sendiri.signing-key-custody-catalog.v1': 'RC-F-TRC-PUBLIC-CUSTODY', 'kasir-sendiri.signing-trust-verification-report.v1': 'RC-F-TRC-PUBLIC-CUSTODY', 'movement-cost-reconstruction-proof.v1': 'RC-F-XM-OPERATOR-EVIDENCE', 'movement_cost_owner_corrections': 'RC-F-XM-OPERATOR-EVIDENCE', 'report-constraint-proof.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'ws04-rehearsal-deviation-log.v1': 'RC-F-OPS-REHEARSAL-EVIDENCE', 'ws04-rehearsal-run-manifest.v1': 'RC-F-OPS-REHEARSAL-EVIDENCE', 'ws04-report-oracle-reconciliation.v1': 'RC-F-OPS-REHEARSAL-EVIDENCE', 'xg-closure-evidence-bundle.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR', 'xg-closure-matrix.v1': 'RC-F-BND-SIGNED-TRUST-ANCHOR'}
EXPECTED_ROW_BASE_DIGEST='c505b29829b5ec262c3f4f67f6e986d25011f292a72b00bfcdf4d8f8e65976c6'
EXPECTED_DEP_TABLE_DIGEST='3c3b33ad8d6ce8fd9fc81e585b01be2db0e79f164a80ed928a9f6289901ecdfd'
EXPECTED_ADDED_PATHS=['docs/ops/artifact-lifecycle-registry-amendment-draft-r1-2026-12.json', 'docs/ops/artifact-lifecycle/artifact-lifecycle-final-report-r1-2026-12.md', 'docs/ops/artifact-lifecycle/artifact-lifecycle-registry-design-r1-2026-12.md', 'docs/ops/artifact-lifecycle/artifact-lifecycle-registry-positive-r1.json', 'docs/ops/artifact-lifecycle/artifact-lifecycle-validation-bundle-r1.json', 'docs/ops/artifact-lifecycle/artifact-lifecycle-validation-transcript-r1.json', 'docs/ops/artifact-lifecycle/execute-committed-bytes-transcript-r1.json']
SOURCE_REGISTRY_OBJECT='315b948c369963a1031315e9dd6c6f71a8542998'
SOURCE_REGISTRY_SHA256='dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433'
SOURCE_CAS_OBJECT='d32876bc8466e3ec1396fb9b3be303059d41f6af'
SOURCE_CAS_SHA256='d0f9b4e4a2139c87cc85e1c46075eabd3e0892e3d67a5eae4ec0e8eece948a92'
EXPECTED_SM_OUTPUT_DIGEST='53e97f7ed27314f64b6582db7a2ac171aef3cbcd6db0c639722efd2c140d9854'
EXPECTED_RT_OUTPUT_DIGEST='d634250e8b321ec955a3d857b760bc70857380916b0390c54356177ff2abd9ff'
EXPECTED_DEP_OUTPUT_DIGEST='ca62ac0005fee89f2bcf0e8ef5100148e5206d51cbb26bec06cc04b9bdd01d29'

class CanonError(Exception): pass

def utf16_key(s):
    return s.encode('utf-16-be',errors='surrogatepass')

def canon(x):
    if x is None: return b'null'
    if x is True: return b'true'
    if x is False: return b'false'
    if isinstance(x,str):
        return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    if isinstance(x,list):
        return b'['+b','.join(canon(v) for v in x)+b']'
    if isinstance(x,dict):
        parts=[]
        for k in sorted(x.keys(),key=utf16_key):
            if not isinstance(k,str): raise CanonError('non-string key')
            parts.append(canon(k)+b':'+canon(x[k]))
        return b'{'+b','.join(parts)+b'}'
    raise CanonError('non-canonical type')

def sha256b(b): return hashlib.sha256(b).hexdigest()

def digest_obj(obj):
    return sha256b(canon({k:v for k,v in obj.items() if k!='outputDigest'}))

def reject_num(x):
    raise ValueError('JSON numeric values are forbidden')

def pairs_hook(pairs):
    out={}
    for k,v in pairs:
        if k in out: raise ValueError('duplicate key')
        out[k]=v
    return out

def parse_canonical(raw):
    try:
        text=raw.decode('utf-8')
        obj=json.loads(text,object_pairs_hook=pairs_hook,parse_int=reject_num,parse_float=reject_num)
        if canon(obj)!=raw: return None,'ROOT_BYTES_NONCANONICAL'
        return obj,None
    except Exception:
        return None,'ROOT_BYTES_NONCANONICAL'

def fail(tok): return {'valid':False,'errorToken':tok}
def ok(): return {'valid':True,'errorToken':'NONE'}

def exact_keys(obj,keys):
    return isinstance(obj,dict) and set(obj.keys())==set(keys)

def is_decimal_u64(s):
    return isinstance(s,str) and re.fullmatch(r'0|[1-9][0-9]*',s or '') is not None and int(s)<=18446744073709551615

def tagged(obj,path,decimal=False):
    if not exact_keys(obj,['present']+(['value'] if isinstance(obj,dict) and obj.get('present') is True else [])):
        if not exact_keys(obj,['present']): return 'RETENTION_TAGGED_PRESENCE_INVALID'
    if not isinstance(obj.get('present'),bool): return 'RETENTION_TAGGED_PRESENCE_INVALID'
    if obj['present'] is False:
        if set(obj.keys())!={'present'}: return 'RETENTION_TAGGED_PRESENCE_INVALID'
        return None
    if 'value' not in obj: return 'RETENTION_TAGGED_PRESENCE_INVALID'
    if decimal and not is_decimal_u64(obj['value']): return 'RETENTION_DURATION_FORMAT_INVALID'
    if not decimal and not isinstance(obj['value'],(str,dict)): return 'RETENTION_TAGGED_PRESENCE_INVALID'
    return None

def string_tree(x):
    if isinstance(x,str): return True
    if isinstance(x,list): return all(string_tree(v) for v in x)
    if isinstance(x,dict): return all(isinstance(k,str) and string_tree(v) for k,v in x.items())
    return False

def validate_state_machine(sm):
    keys=['artifactVersion','authorityState','eventEnumVersion','guards','illegalTransitionRule','initialState','machineId','outputDigest','schema','stateEnumVersion','states','terminalStates','transitions']
    if not exact_keys(sm,keys): return fail('STATE_MACHINE_SCHEMA_INVALID')
    if sm.get('schema')!='artifact-lifecycle-state-machine.v1' or sm.get('artifactVersion')!='1': return fail('STATE_MACHINE_SCHEMA_INVALID')
    if sm.get('authorityState')!='PARTIAL-DESIGN-CANDIDATE' or sm.get('machineId')!='artifact-lifecycle-state-machine-r1' or sm.get('stateEnumVersion')!='artifact-lifecycle-state-enum.v1' or sm.get('eventEnumVersion')!='artifact-lifecycle-event-enum.v1' or sm.get('illegalTransitionRule')!='ANY_FROM_EVENT_PAIR_NOT_LISTED_IS_FAIL_CLOSED' or sm.get('initialState')!='REGISTERED': return fail('STATE_MACHINE_SCHEMA_INVALID')
    states=sm.get('states'); trans=sm.get('transitions'); guards=sm.get('guards'); terms=sm.get('terminalStates')
    if not isinstance(states,list) or not isinstance(trans,list) or not isinstance(guards,list) or not isinstance(terms,list): return fail('STATE_MACHINE_SCHEMA_INVALID')
    seen=[]
    for st in states:
        if not exact_keys(st,['disposition','meaning','state','stateKind']) or not all(isinstance(st[k],str) for k in st): return fail('STATE_MACHINE_SCHEMA_INVALID')
        if st['state'] in seen: return fail('STATE_MACHINE_STATE_DUPLICATE')
        seen.append(st['state'])
        if st['state'] not in EXPECTED_STATES: return fail('STATE_MACHINE_STATE_UNKNOWN')
    if set(seen)!=set(EXPECTED_STATES): return fail('STATE_MACHINE_STATE_MISSING')
    if seen!=sorted(seen,key=utf16_key): return fail('STATE_MACHINE_ORDERING_INVALID')
    disp={s['state']:s['disposition'] for s in states}
    if disp.get('REGISTERED')!='INITIAL' or sum(1 for s in states if s['disposition']=='INITIAL')!=1: return fail('STATE_MACHINE_STATE_INVALID')
    for s in states:
        want='TERMINAL' if s['state'] in ['DESTROYED','WITHDRAWN'] else ('INITIAL' if s['state']=='REGISTERED' else 'NONTERMINAL')
        if s['disposition']!=want: return fail('STATE_MACHINE_STATE_INVALID')
    if terms!=sorted(terms,key=utf16_key) or set(terms)!={'DESTROYED','WITHDRAWN'}: return fail('STATE_MACHINE_TERMINAL_SET_MISMATCH')
    gseen=[]
    for g in guards:
        if not exact_keys(g,['guardId','guardKind','semantics']) or not all(isinstance(g[k],str) for k in g): return fail('STATE_MACHINE_SCHEMA_INVALID')
        if g['guardId'] in gseen: return fail('STATE_MACHINE_GUARD_DUPLICATE')
        gseen.append(g['guardId'])
    if set(gseen)!=set(EXPECTED_GUARDS): return fail('STATE_MACHINE_GUARD_SET_MISMATCH')
    if gseen!=sorted(gseen,key=utf16_key): return fail('STATE_MACHINE_ORDERING_INVALID')
    gused=[]; tuples=[]
    outgoing={s:0 for s in seen}
    for tr in trans:
        if not exact_keys(tr,['dispositionEvidence','event','from','guard','to']) or not all(isinstance(tr[k],str) for k in tr): return fail('STATE_MACHINE_SCHEMA_INVALID')
        if tr['from'] not in seen or tr['to'] not in seen: return fail('STATE_MACHINE_TRANSITION_ENDPOINT_UNKNOWN')
        if tr['guard'] not in gseen: return fail('STATE_MACHINE_GUARD_UNDEFINED')
        tup=(tr['from'],tr['event'],tr['to'])
        if tup in tuples: return fail('STATE_MACHINE_TRANSITION_DUPLICATE')
        tuples.append(tup); gused.append(tr['guard']); outgoing[tr['from']]+=1
    for s in seen:
        if disp[s]=='TERMINAL' and outgoing[s]: return fail('STATE_MACHINE_TERMINAL_HAS_OUTGOING')
        if disp[s]!='TERMINAL' and not outgoing[s]: return fail('STATE_MACHINE_NONTERMINAL_NO_OUTGOING')
    if set(gused)!=set(gseen): return fail('STATE_MACHINE_GUARD_UNUSED')
    if [(x['from'],x['event'],x['to']) for x in trans] != sorted([(x['from'],x['event'],x['to']) for x in trans],key=lambda t:(utf16_key(t[0]),utf16_key(t[1]),utf16_key(t[2]))): return fail('STATE_MACHINE_ORDERING_INVALID')
    if set(tuples)!=set(EXPECTED_TRANSITIONS): return fail('STATE_MACHINE_TRANSITION_TABLE_MISMATCH')
    if digest_obj(sm)!=sm.get('outputDigest') or sm.get('outputDigest')!=EXPECTED_SM_OUTPUT_DIGEST: return fail('OUTPUT_DIGEST_MISMATCH')
    return ok()

def validate_axis(ax,which):
    keys=['durationDecision','fixedPolicy','ownerDecisionRef','structuralFloor'] + (['ownerDurationUtcMicros'] if which=='min' else ['hardMaximumUtcMicros','ownerMaximumUtcMicros'])
    if not exact_keys(ax,keys): return 'RETENTION_TAXONOMY_SCHEMA_INVALID'
    if not isinstance(ax['structuralFloor'],str) or not ax['structuralFloor']: return 'RETENTION_TAXONOMY_SCHEMA_INVALID'
    if ax['durationDecision'] not in ['FIXED_POLICY','GOVERNANCE_DEFAULT','NOT_APPLICABLE','OWNER_OPEN_UNDECIDED','STRUCTURAL_INDEFINITE']: return 'RETENTION_TAXONOMY_SCHEMA_INVALID'
    e=tagged(ax['fixedPolicy'],'fixedPolicy')
    if e: return e
    if ax['fixedPolicy']['present'] and not string_tree(ax['fixedPolicy']['value']): return 'RETENTION_TAXONOMY_SCHEMA_INVALID'
    e=tagged(ax['ownerDecisionRef'],'ownerDecisionRef')
    if e: return e
    if which=='min': e=tagged(ax['ownerDurationUtcMicros'],'ownerDurationUtcMicros',True)
    else:
        e=tagged(ax['ownerMaximumUtcMicros'],'ownerMaximumUtcMicros',True) or tagged(ax['hardMaximumUtcMicros'],'hardMaximumUtcMicros',True)
    if e: return e
    if which=='max':
        om=ax['ownerMaximumUtcMicros']; hm=ax['hardMaximumUtcMicros']
        if om['present'] and hm['present'] and int(om['value'])>int(hm['value']): return 'RETENTION_AXIS_CONFLICT'
    return None

def validate_retention(rt):
    keys=['artifactVersion','authorityState','axisModel','classes','outputDigest','schema','taxonomyId']
    if not exact_keys(rt,keys): return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
    if rt.get('schema')!='artifact-retention-class-taxonomy.v1' or rt.get('artifactVersion')!='1' or rt.get('authorityState')!='PARTIAL-DESIGN-CANDIDATE' or rt.get('taxonomyId')!='artifact-retention-class-taxonomy-r1': return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
    classes=rt.get('classes')
    if not isinstance(classes,list): return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
    seen=[]
    for c in classes:
        ckeys=['cleanupDependencyRule','destructionSemantics','legalHoldSemantics','maximumRetention','minimumRetention','plaintextExposure','retentionClass','sourceCasClass']
        if not exact_keys(c,ckeys): return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
        if c['retentionClass'] in seen: return fail('RETENTION_CLASS_DUPLICATE')
        seen.append(c['retentionClass'])
        if c['retentionClass'] not in EXPECTED_CLASSES: return fail('RETENTION_CLASS_UNKNOWN')
        if not isinstance(c['sourceCasClass'],str) or not isinstance(c['plaintextExposure'],str): return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
        e=validate_axis(c['minimumRetention'],'min') or validate_axis(c['maximumRetention'],'max')
        if e: return fail(e)
        mn=c['minimumRetention']['ownerDurationUtcMicros']; mx=c['maximumRetention']['ownerMaximumUtcMicros']
        if mn['present'] and mx['present'] and int(mx['value'])<int(mn['value']): return fail('RETENTION_AXIS_CONFLICT')
        ds=c['destructionSemantics']
        if not exact_keys(ds,['allowedMethods','compositeDestructionRule','cryptoEraseEquivalence','evidenceRequired','methodDecision']): return fail('RETENTION_DESTRUCTION_INVALID')
        if not isinstance(ds['allowedMethods'],list) or not ds['allowedMethods'] or len(set(ds['allowedMethods']))!=len(ds['allowedMethods']) or not all(isinstance(x,str) for x in ds['allowedMethods']): return fail('RETENTION_DESTRUCTION_INVALID')
        if ds['allowedMethods']!=sorted(ds['allowedMethods'],key=utf16_key): return fail('RETENTION_DESTRUCTION_INVALID')
        if not all(isinstance(ds[k],str) and ds[k] for k in ['compositeDestructionRule','cryptoEraseEquivalence','evidenceRequired','methodDecision']): return fail('RETENTION_DESTRUCTION_INVALID')
        lh=c['legalHoldSemantics']
        if not exact_keys(lh,['holdPrecedence','machineRef','propagationScope','releaseEffect']): return fail('RETENTION_LEGAL_HOLD_INVALID')
        if lh['machineRef']!='artifact-cas-legal-hold-lifecycle.v1' or lh['holdPrecedence']!='BLOCKS_ALL_DESTRUCTION_ALTERATION_CRYPTO_ERASE' or lh['releaseEffect']!='IMMEDIATELY_DUE_OR_OWNER_DEVIATION': return fail('RETENTION_LEGAL_HOLD_INVALID')
        if not isinstance(lh['propagationScope'],str) or not lh['propagationScope']: return fail('RETENTION_LEGAL_HOLD_INVALID')
        if c['cleanupDependencyRule']!='NO_CLEANUP_WHEN_DEPENDENCY_REFS_UNRESOLVED': return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
    if set(seen)!=set(EXPECTED_CLASSES): return fail('RETENTION_CLASS_MISSING')
    if seen!=sorted(seen,key=utf16_key): return fail('RETENTION_TAXONOMY_SCHEMA_INVALID')
    if digest_obj(rt)!=rt.get('outputDigest') or rt.get('outputDigest')!=EXPECTED_RT_OUTPUT_DIGEST: return fail('OUTPUT_DIGEST_MISMATCH')
    return ok()

def validate_dependency(dep):
    keys=['artifactUniverse','artifactVersion','authorityState','dependencyOrderId','edges','outputDigest','rankDerivation','ranks','schema','topologicalOrder']
    if not exact_keys(dep,keys): return fail('DEPENDENCY_ORDER_SCHEMA_INVALID')
    if dep.get('schema')!='artifact-dependency-order.v1' or dep.get('artifactVersion')!='1' or dep.get('authorityState')!='PARTIAL-DESIGN-CANDIDATE' or dep.get('dependencyOrderId')!='artifact-dependency-order-r1': return fail('DEPENDENCY_ORDER_SCHEMA_INVALID')
    uni=dep['artifactUniverse']
    if not exact_keys(uni,['artifactSchemas','count','source']) or uni.get('artifactSchemas')!=EXPECTED_ARTIFACTS or uni.get('count')!=str(len(EXPECTED_ARTIFACTS)): return fail('DEPENDENCY_UNIVERSE_INVALID')
    edges=dep['edges']
    if not isinstance(edges,list): return fail('DEPENDENCY_ORDER_SCHEMA_INVALID')
    pairs=[]
    for ed in edges:
        if not exact_keys(ed,['edgeKind','predecessor','reason','successor']) or not all(isinstance(ed[k],str) for k in ed): return fail('DEPENDENCY_ORDER_SCHEMA_INVALID')
        if ed['predecessor'] not in EXPECTED_ARTIFACTS or ed['successor'] not in EXPECTED_ARTIFACTS: return fail('DEPENDENCY_EDGE_ENDPOINT_UNKNOWN')
        if ed['predecessor']==ed['successor']: return fail('DEPENDENCY_SELF_EDGE')
        pair=(ed['predecessor'],ed['successor'])
        if pair in pairs: return fail('DEPENDENCY_EDGE_DUPLICATE')
        pairs.append(pair)
    if pairs!=sorted(pairs,key=lambda t:(utf16_key(t[0]),utf16_key(t[1]))): return fail('DEPENDENCY_EDGE_ORDERING_INVALID')
    preds={a:[] for a in EXPECTED_ARTIFACTS}
    for a,b in pairs: preds[b].append(a)
    rank={}; indeg={a:len(preds[a]) for a in EXPECTED_ARTIFACTS}; ready=sorted([a for a in EXPECTED_ARTIFACTS if indeg[a]==0],key=utf16_key); order=[]
    while ready:
        a=ready.pop(0); order.append(a)
        rank[a]=0 if not preds[a] else 1+max(rank[p] for p in preds[a])
        for x,y in pairs:
            if x==a:
                indeg[y]-=1
                if indeg[y]==0:
                    ready.append(y); ready.sort(key=utf16_key)
    if len(order)!=len(EXPECTED_ARTIFACTS): return fail('DEPENDENCY_CYCLE_DETECTED')
    gotranks={r.get('artifactSchema'):r.get('dependencyOrderRank') for r in dep['ranks'] if isinstance(r,dict)} if isinstance(dep['ranks'],list) else {}
    if len(gotranks)!=len(EXPECTED_ARTIFACTS): return fail('DEPENDENCY_RANK_MISMATCH')
    for a in EXPECTED_ARTIFACTS:
        if gotranks.get(a)!=str(rank[a]): return fail('DEPENDENCY_RANK_MISMATCH')
    if dep['topologicalOrder']!=order: return fail('DEPENDENCY_TOPOLOGICAL_ORDER_MISMATCH')
    tabledigest=sha256b(canon({'edges':dep['edges'],'ranks':dep['ranks'],'topologicalOrder':dep['topologicalOrder']}))
    if tabledigest!=EXPECTED_DEP_TABLE_DIGEST: return fail('DEPENDENCY_ORDER_TABLE_MISMATCH')
    if digest_obj(dep)!=dep.get('outputDigest') or dep.get('outputDigest')!=EXPECTED_DEP_OUTPUT_DIGEST: return fail('OUTPUT_DIGEST_MISMATCH')
    return ok()

def base_rows(artifacts):
    return [{'artifactRole':r['artifactRole'],'artifactSchema':r['artifactSchema'],'custodyFamily':r['custodyFamily'],'familyId':r['familyId'],'normalizationState':r['normalizationState'],'registrySection':r['registrySection'],'rowId':r['rowId']} for r in artifacts]

def validate_root(obj):
    keys=['artifactVersion','artifacts','authorityState','createdAtUtcMicros','dependencyOrder','lifecycleStateMachine','outputDigest','producer','registryId','retentionTaxonomy','schema','sourceArtifactRowsDigest','sourceCasContract','sourceRegistry']
    if not exact_keys(obj,keys): return fail('ROOT_SCHEMA_INVALID')
    if obj.get('schema')!='artifact-lifecycle-registry.v1' or obj.get('artifactVersion')!='1' or obj.get('authorityState')!='PARTIAL-DESIGN-CANDIDATE' or obj.get('registryId')!='artifact-lifecycle-registry-r1-2026-12' or obj.get('producer')!='x/plan-artifact-lifecycle-r1' or obj.get('createdAtUtcMicros')!='0': return fail('ROOT_SCHEMA_INVALID')
    sr=obj.get('sourceRegistry')
    if not exact_keys(sr,['blobSha256','gitBlobObject','path','registryCandidateRevision']) or sr.get('gitBlobObject')!=SOURCE_REGISTRY_OBJECT or sr.get('blobSha256')!=SOURCE_REGISTRY_SHA256: return fail('ROOT_SOURCE_REGISTRY_MISMATCH')
    sc=obj.get('sourceCasContract')
    if not exact_keys(sc,['blobSha256','gitBlobObject','path']) or sc.get('gitBlobObject')!=SOURCE_CAS_OBJECT or sc.get('blobSha256')!=SOURCE_CAS_SHA256: return fail('ROOT_SOURCE_CAS_MISMATCH')
    for name,fn in [('lifecycleStateMachine',validate_state_machine),('retentionTaxonomy',validate_retention),('dependencyOrder',validate_dependency)]:
        r=fn(obj.get(name))
        if not r['valid']: return r
    arts=obj.get('artifacts')
    if not isinstance(arts,list): return fail('REGISTRY_ROW_SCHEMA_INVALID')
    schemas=[]
    rowkeys=['artifactRole','artifactSchema','casEvidenceMapping','cleanupInteraction','custodyFamily','dependencyOrderRank','familyId','lifecycleState','nativeEvidenceMapping','normalizationState','registrySection','retentionClass','rowId']
    for row in arts:
        if not exact_keys(row,rowkeys) or not all(isinstance(row[k],str) for k in rowkeys): return fail('REGISTRY_ROW_SCHEMA_INVALID')
        if row['artifactSchema'] in schemas: return fail('REGISTRY_ROW_DUPLICATE_SCHEMA')
        schemas.append(row['artifactSchema'])
        if row['artifactSchema'] not in EXPECTED_ARTIFACTS: return fail('REGISTRY_ROW_UNIVERSE_MISMATCH')
        if row['retentionClass'] not in EXPECTED_CLASSES: return fail('RETENTION_ROW_CLASS_UNKNOWN')
        if EXPECTED_RETENTION_MAP.get(row['artifactSchema'])!=row['retentionClass']: return fail('RETENTION_ROW_CLASS_MISMATCH')
        if row['lifecycleState']!='REGISTERED': return fail('LIFECYCLE_ROW_STATE_INVALID')
        if row['casEvidenceMapping'] not in ['F-BND','F-EM6','F-OPS','F-PROJ','F-TRC','F-XM']: return fail('REGISTRY_ROW_SCHEMA_INVALID')
        if row['cleanupInteraction']!='CHAIN_AWARE_NO_CLEANUP_WHEN_DEPENDENCY_UNRESOLVED': return fail('REGISTRY_ROW_SCHEMA_INVALID')
    if schemas!=EXPECTED_ARTIFACTS: return fail('REGISTRY_ROW_UNIVERSE_MISMATCH')
    if sha256b(canon(base_rows(arts)))!=EXPECTED_ROW_BASE_DIGEST or obj.get('sourceArtifactRowsDigest')!=EXPECTED_ROW_BASE_DIGEST: return fail('REGISTRY_ROW_SOURCE_DIGEST_MISMATCH')
    deprank={r['artifactSchema']:r['dependencyOrderRank'] for r in obj['dependencyOrder']['ranks']}
    for row in arts:
        if row['dependencyOrderRank']!=deprank.get(row['artifactSchema']): return fail('DEPENDENCY_ROW_RANK_MISMATCH')
    if digest_obj(obj)!=obj.get('outputDigest'): return fail('OUTPUT_DIGEST_MISMATCH')
    return ok()

def validate_amendment(obj,positive_bytes):
    keys=['addedPaths','amendmentId','artifactVersion','authorityState','gateId','implementationAuthorization','lifecycleRegistryRef','nonAuthorityStatement','operation','outputDigest','ownerRowsDisposition','productionGo','registryRowsDisposition','rowEffects','schema','targetRegistry']
    if not exact_keys(obj,keys): return fail('AMENDMENT_SCHEMA_INVALID')
    if obj.get('schema')!='cross-design-artifact-registry-amendment-draft.v1' or obj.get('artifactVersion')!='1' or obj.get('authorityState')!='PARTIAL-DESIGN-CANDIDATE' or obj.get('amendmentId')!='artifact-lifecycle-registry-amendment-draft-r1-2026-12' or obj.get('gateId')!='R4-REG-RETENTION-DEPENDENCY-ORDER-GATE' or obj.get('operation')!='ADD_LIFECYCLE_RETENTION_DEPENDENCY_DIMENSIONS_NONAUTHORITATIVE': return fail('AMENDMENT_SCHEMA_INVALID')
    tr=obj.get('targetRegistry')
    if not exact_keys(tr,['blobSha256','gitBlobObject','path','registryCandidateRevision']) or tr.get('gitBlobObject')!=SOURCE_REGISTRY_OBJECT or tr.get('blobSha256')!=SOURCE_REGISTRY_SHA256: return fail('AMENDMENT_TARGET_REGISTRY_MISMATCH')
    lr=obj.get('lifecycleRegistryRef')
    if not exact_keys(lr,['path','schema','schemaVersion','sha256']) or lr.get('sha256')!=sha256b(positive_bytes): return fail('AMENDMENT_SUBJECT_DIGEST_MISMATCH')
    if obj.get('addedPaths')!=EXPECTED_ADDED_PATHS: return fail('AMENDMENT_ADDED_PATHS_INVALID')
    effects=obj.get('rowEffects')
    if not isinstance(effects,list) or len(effects)!=len(EXPECTED_ARTIFACTS): return fail('AMENDMENT_ROW_EFFECT_MISMATCH')
    pobj,_=parse_canonical(positive_bytes)
    byschema={r['artifactSchema']:r for r in pobj['artifacts']} if pobj else {}
    for i,a in enumerate(EXPECTED_ARTIFACTS):
        if i>=len(effects) or not exact_keys(effects[i],['artifactSchema','dependencyOrderRank','lifecycleState','operation','retentionClass']): return fail('AMENDMENT_ROW_EFFECT_MISMATCH')
        e=effects[i]; src=byschema.get(a,{})
        if e['artifactSchema']!=a or e['operation']!='UPSERT_LIFECYCLE_DIMENSIONS_NONAUTHORITATIVE' or e['retentionClass']!=src.get('retentionClass') or e['lifecycleState']!=src.get('lifecycleState') or e['dependencyOrderRank']!=src.get('dependencyOrderRank'): return fail('AMENDMENT_ROW_EFFECT_MISMATCH')
    if obj.get('nonAuthorityStatement')!='This draft is a design candidate only. It does not ratify the registry, close ADV-06, authorize implementation, change owner rows, or permit production GO.': return fail('AMENDMENT_NON_AUTHORITY_VIOLATION')
    if obj.get('ownerRowsDisposition')!='UNTOUCHED' or obj.get('registryRowsDisposition')!='STILL_BLOCKED' or obj.get('implementationAuthorization')!='NONE' or obj.get('productionGo')!='NONE': return fail('AMENDMENT_NON_AUTHORITY_VIOLATION')
    if digest_obj(obj)!=obj.get('outputDigest'): return fail('AMENDMENT_OUTPUT_DIGEST_MISMATCH')
    return ok()

def validate_bundle(bundle,positive_sha256=None):
    keys=['artifactVersion','bundleId','createdAtUtcMicros','negativeFixtures','outputDigest','positiveControl','schema']
    if not exact_keys(bundle,keys) or bundle.get('schema')!='artifact-lifecycle-registry.validation-bundle.v1' or bundle.get('artifactVersion')!='1': return fail('VALIDATION_BUNDLE_SCHEMA_INVALID')
    if bundle.get('bundleId')!='artifact-lifecycle-validation-bundle-r1' or bundle.get('createdAtUtcMicros')!='0': return fail('VALIDATION_BUNDLE_SCHEMA_INVALID')
    pc=bundle.get('positiveControl')
    if not exact_keys(pc,['path','sha256']) or pc.get('path')!='docs/ops/artifact-lifecycle/artifact-lifecycle-registry-positive-r1.json': return fail('VALIDATION_BUNDLE_SCHEMA_INVALID')
    if positive_sha256 is not None and pc.get('sha256')!=positive_sha256: return fail('VALIDATION_BUNDLE_POSITIVE_CONTROL_MISMATCH')
    fixtures=bundle.get('negativeFixtures')
    if not isinstance(fixtures,list) or not fixtures: return fail('VALIDATION_BUNDLE_SCHEMA_INVALID')
    ids=[]
    for fx in fixtures:
        if not exact_keys(fx,['expected','id','objectCanonicalHex','target']): return fail('VALIDATION_BUNDLE_FIXTURE_SCHEMA_INVALID')
        if not isinstance(fx['id'],str) or not re.fullmatch(r'[A-Z0-9-]+',fx['id']) or fx['id'] in ids: return fail('VALIDATION_BUNDLE_FIXTURE_SCHEMA_INVALID')
        ids.append(fx['id'])
        if fx['target'] not in ['registry','amendment']: return fail('VALIDATION_BUNDLE_FIXTURE_SCHEMA_INVALID')
        if not isinstance(fx['expected'],str) or not re.fullmatch(r'[A-Z0-9_:-]+',fx['expected']): return fail('VALIDATION_BUNDLE_FIXTURE_SCHEMA_INVALID')
        h=fx['objectCanonicalHex']
        if not isinstance(h,str) or not h or len(h)%2 or re.fullmatch(r'[0-9a-f]+',h) is None: return fail('VALIDATION_BUNDLE_FIXTURE_SCHEMA_INVALID')
    if digest_obj(bundle)!=bundle.get('outputDigest'): return fail('VALIDATION_BUNDLE_OUTPUT_DIGEST_MISMATCH')
    return ok()

def run(positive_path,bundle_path,amendment_path):
    pb=open(positive_path,'rb').read(); bb=open(bundle_path,'rb').read(); ab=open(amendment_path,'rb').read()
    positive,err=parse_canonical(pb)
    pv=fail(err) if err else validate_root(positive)
    amendment,err2=parse_canonical(ab)
    av=fail(err2) if err2 else (validate_amendment(amendment,pb) if pv['valid'] else fail('POSITIVE_INVALID'))
    bundle,err3=parse_canonical(bb)
    results=[]
    if err3: results=[{'actual':'ROOT_BYTES_NONCANONICAL','expected':'BUNDLE_PARSE','id':'BUNDLE-PARSE','ok':False}]
    else:
        bv=validate_bundle(bundle,sha256b(pb))
        if not bv['valid']: results=[{'actual':bv['errorToken'],'expected':'BUNDLE_SCHEMA_VALID','id':'BUNDLE-SCHEMA','ok':False}]
        else:
            for fx in bundle['negativeFixtures']:
                try:
                    raw=bytes.fromhex(fx['objectCanonicalHex'])
                    obj,pe=parse_canonical(raw)
                    if pe: actual=pe
                    elif fx['target']=='amendment': actual=validate_amendment(obj,pb)['errorToken']
                    else: actual=validate_root(obj)['errorToken']
                except Exception:
                    actual='HARNESS_EXCEPTION'
                results.append({'actual':actual,'expected':fx['expected'],'id':fx['id'],'ok':actual==fx['expected']})
    passed=str(sum(1 for r in results if r['ok'])); total=str(len(results))
    out={'amendmentLength':str(len(ab)),'amendmentSha256':sha256b(ab),'amendmentValid':av['valid'],'negativeFixturesPassed':passed,'negativeFixturesTotal':total,'positiveLength':str(len(pb)),'positiveSha256':sha256b(pb),'positiveValid':pv['valid'],'results':results,'validationBundleLength':str(len(bb)),'validationBundleSha256':sha256b(bb),'verdict':'PASS' if pv['valid'] and av['valid'] and all(r['ok'] for r in results) and len(results)>0 else 'FAIL'}
    sys.stdout.write(canon(out).decode('utf-8'))

if __name__=='__main__':
    if len(sys.argv)!=4:
        sys.stderr.write('usage: validator.py positive.json validation-bundle.json amendment-draft.json\n'); sys.exit(2)
    run(sys.argv[1],sys.argv[2],sys.argv[3])

```

## 8. Validation transcript contract

The transcript is `artifact-lifecycle-validation-transcript-r1.json`. It is valid only when the validator prints exactly those bytes from committed inputs. A transcript copied from a working-tree run, an autocrlf-normalized file, or an edited fixture is not evidence.

## 9. Honest status

Status is **PARTIAL-DESIGN-CANDIDATE**. Known limits: the dependency edges are conservative design-authored candidates, not a ratified upstream semantic dependency closure; owner MIN-R/MAX-R numeric decisions remain absent; legal-hold and destruction procedures are inherited as semantics from artifact-CAS but no production implementation exists; conditional upstream rows remain blocked/conditional. This artifact does not close ADV-06 and does not authorize implementation or production use.
