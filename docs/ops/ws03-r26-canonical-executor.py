#!/usr/bin/env python3
# cross-design-artifact-registry canonical extraction executor v5.5 — COMMITTED, executable
# usage: python executor.py selftest                          -> embedded probes, JSON results
#        python executor.py extract <pin-commit>              -> JSONL verdicts per universe member
#        python executor.py verify <pin-commit>               -> universe digest + unknown count
#        python executor.py verify-registry <evalCommit> <regpath> -> pin coherence + lag disclosure + positive-control schema/golden-vector closure, FAIL nonzero on violation
import json, re, subprocess, hashlib, sys, struct
NEG_CUES = ['belum ', 'tidak ', 'bukan ', 'not ', 'non-', 'no longer', 'belum pernah', 'bukanlah ']
HIST_RX = re.compile(r'\br\d+\b|round\s*\d+|sebelumnya|terdahulu|was\b|previously|historis|lalu\b', re.I)
TOKEN_RX = re.compile(r'\b(READY-INTEGRATE|NEEDS-CHANGES)\b')
WHOLE_LINE_RX = re.compile(r'^\s*(?:[-*]\s*)?(?:\*\*|__)?(READY-INTEGRATE|NEEDS-CHANGES)[.:]?(?:\*\*|__)?\s*[.:]?\s*$')
UNIVERSE_RX = re.compile(r'^docs/reviews/[a-z0-9-]*independent-review[a-z0-9-]*\.md$')
ROUND_RX = re.compile(r'-(?:round|r)(\d+)-independent-review-')
HEX64_RX = re.compile(r'^[0-9a-f]{64}$')
COMMIT_RX = re.compile(r'^[0-9a-f]{40}$')
DECIMAL_RX = re.compile(r'-?(0|[1-9][0-9]*)$')
ROOT_FIELDS = {
    'schema', 'revalidationId', 'registryCandidateId', 'registryRevision', 'lagWindow',
    'registryContentDigest', 'evaluatedIntegrationBranch', 'evaluatedIntegrationCommit',
    'dependencySetDigest', 'entries', 'addedPaths', 'familyEffects', 'decision',
    'ownerDecisionRefs', 'createdUtcMicros', 'witnessRefs'
}
ENTRY_FIELDS = {'path', 'pinnedSha256', 'currentSha256', 'status', 'classification'}
FAMILY_EFFECT_FIELDS = {'effect', 'evidenceEntryPaths', 'note'}
LAG_REQUIRED_FIELDS = {'evaluatedCommit', 'pinnedUniverseDigest', 'evaluatedUniverseDigest', 'addedPaths'}
LAG_KNOWN_FIELDS = LAG_REQUIRED_FIELDS | {'addedPathsDigests'}
ROOT_ADDED_FIELDS = {'path', 'currentSha256', 'note'}
OWNER_REF_FIELDS = {'artifactSchema', 'contentId', 'role'}
WITNESS_FIELDS = {'witnessId', 'witnessKind', 'evidenceRef'}
DECISION_FIELDS = {'kind', 'decisionUtcMicros'}
RESOLUTION_DOMAIN_FIELDS = {'schema', 'resolutionDomainId', 'resolutionRule', 'artifacts'}
RESOLUTION_ARTIFACT_FIELDS = {'artifactSchema', 'role', 'contentId', 'bytesHex'}
RESOLUTION_DOMAIN_SCHEMA = 'cross-design-artifact-reference-resolution-inventory.v1'
HEX_EVEN_RX = re.compile(r'^[0-9a-f]*$')
REVALIDATION_SCHEMA = 'cross-design-artifact-registry-revalidation.v1'
REGISTRY_PATH = 'docs/ops/cross-design-artifact-registry-v1-2026-12.md'
SEMANTIC_AUTHORITY_GROUPS = {
    'crossdesign-base-semantic-authority', 'xg22-exact-lineage-semantic-authority',
    'xg25-signing-trust-custody-semantic-authority', 'ws01-scale-cost-semantic-authority',
    'ws04-rehearsal-semantic-authority', 'em6-streaming-semantic-authority',
    'partition-registry-semantic-authority'
}
UNIVERSE_CACHE = {}
BLOB_CACHE = {}
VERDICT_CACHE = {}
CATFILE_BATCH = None
class GitFailure(Exception):
    def __init__(self, args, returncode, stderr):
        super().__init__('git subprocess failed')
        self.args = args
        self.returncode = returncode
        self.stderr = stderr
def git_bytes(args):
    r = subprocess.run(args, capture_output=True)
    if r.returncode != 0:
        raise GitFailure(args, r.returncode, r.stderr)
    return r.stdout
def write_bytes(data, err=False):
    (sys.stderr.buffer if err else sys.stdout.buffer).write(data)
def write_json(obj, err=False):
    write_bytes((json.dumps(obj, indent=1) + '\n').encode('utf-8'), err)
def utf16_key(s):
    return s.encode('utf-16-be', 'surrogatepass')
def utf16_sorted(values):
    return sorted(values, key=utf16_key)
def canonical_string(s):
    out = []
    for ch in s:
        o = ord(ch)
        if ch == chr(34): out.append(chr(92) + chr(34))
        elif ch == chr(92): out.append(chr(92) + chr(92))
        elif o < 32: out.append(chr(92) + 'u%04x' % o)
        else: out.append(ch)
    return chr(34) + ''.join(out) + chr(34)
def canon_json(v):
    if v is None: return 'null'
    if v is True: return 'true'
    if v is False: return 'false'
    if isinstance(v, str): return canonical_string(v)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        raise ValueError('bare JSON number forbidden')
    if isinstance(v, list): return '[' + ','.join(canon_json(x) for x in v) + ']'
    if isinstance(v, dict):
        return '{' + ','.join(canonical_string(k) + ':' + canon_json(v[k]) for k in sorted(v, key=utf16_key)) + '}'
    raise TypeError(type(v).__name__)
def find_bare_numbers(v, path='$'):
    if v is None or isinstance(v, (str, bool)): return []
    if isinstance(v, (int, float)): return [path]
    if isinstance(v, list):
        out = []
        for i, x in enumerate(v): out += find_bare_numbers(x, path + '/' + str(i))
        return out
    if isinstance(v, dict):
        out = []
        for k in sorted(v, key=utf16_key): out += find_bare_numbers(v[k], path + '/' + k)
        return out
    return [path]
def sha256_hex(data):
    return hashlib.sha256(data).hexdigest()
def path_set_digest(paths):
    return hashlib.sha256(''.join(p + '\n' for p in paths).encode('utf-8')).hexdigest()
def dependency_set_digest(entries):
    pre = b'crossdesign-registry-dep-set/v1' + b'\0' + struct.pack('>Q', len(entries))
    for entry in entries:
        canon = canon_json(entry).encode('utf-8')
        pre += struct.pack('>Q', len(canon)) + canon
    return 'sha256:' + hashlib.sha256(pre).hexdigest(), len(pre)
def extract_machine_block_text(txt):
    bt = chr(96) * 3
    m = re.search(bt + r'json\n(\{\n  "schema": "cross-design-artifact-registry-currency\.v3".*?\n\})\n' + bt, txt, re.S)
    return json.loads(m.group(1)) if m else None
def catfile_batch(spec):
    global CATFILE_BATCH
    if CATFILE_BATCH is None or CATFILE_BATCH.poll() is not None:
        CATFILE_BATCH = subprocess.Popen(['git', 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    CATFILE_BATCH.stdin.write((spec + chr(10)).encode('utf-8'))
    CATFILE_BATCH.stdin.flush()
    header = CATFILE_BATCH.stdout.readline().decode('utf-8', 'replace').rstrip(chr(10))
    if header.endswith(' missing') or not header:
        return None
    parts = header.split()
    if len(parts) < 3 or parts[1] != 'blob':
        return None
    size = int(parts[2])
    data = CATFILE_BATCH.stdout.read(size)
    CATFILE_BATCH.stdout.read(1)
    return data
def git_blob_or_none(commit, path):
    key = (commit, path)
    if key not in BLOB_CACHE:
        BLOB_CACHE[key] = catfile_batch(commit + ':' + path)
    return BLOB_CACHE[key]
def verdict_at(commit, path):
    key = (commit, path)
    if key not in VERDICT_CACHE:
        blob = git_blob_or_none(commit, path)
        VERDICT_CACHE[key] = extract_verdict(blob.decode('utf-8', 'replace')) if blob is not None else 'UNKNOWN'
    return VERDICT_CACHE[key]
def segment_sentences(text):
    segs = []; start = 0
    for i, ch in enumerate(text):
        if ch in '.!?;\n':
            segs.append(text[start:i+1]); start = i+1
    if start < len(text): segs.append(text[start:])
    return segs
def scan_assertions(window_text):
    out = []
    for line in window_text.split('\n'):
        wm = WHOLE_LINE_RX.match(line)
        if wm:
            low = line.lower()
            if not any(c in low[:low.find(wm.group(1).lower())] for c in NEG_CUES): out.append(wm.group(1))
            continue
        if re.match(r'^\s*[-*]?\s*Verdict\s*:', line, re.I):
            for seg in segment_sentences(line):
                if HIST_RX.search(seg): continue
                low = seg.lower()
                for mm in TOKEN_RX.finditer(seg):
                    if not any(c in low[:mm.start()] for c in NEG_CUES): out.append(mm.group(1))
            continue
        for seg in segment_sentences(line):
            if HIST_RX.search(seg): continue
            low = seg.lower()
            if 'verdict' not in low: continue
            for mm in TOKEN_RX.finditer(seg):
                if any(c in low[:mm.start()] for c in NEG_CUES): continue
                if seg[:mm.start()].count('`') % 2 == 1: continue
                out.append(mm.group(1))
    return out
def extract_verdict(txt):
    lines = txt.split('\n'); toks = []
    for i, l in enumerate(lines[:80]):
        if re.match(r'^#{1,3}\s+0?\.?\s*Verdict', l):
            toks += scan_assertions('\n'.join(lines[i:i+40])); break
    for l in lines[:30]:
        mm = re.match(r'^Verdict:\s*\*\*(READY-INTEGRATE|NEEDS-CHANGES)\*\*', l)
        if mm:
            low = l.lower()
            if not any(c in low[:low.find(mm.group(1).lower())] for c in NEG_CUES): toks.append(mm.group(1))
            break
    if 'NEEDS-CHANGES' in toks: return 'NEEDS-CHANGES'
    if 'READY-INTEGRATE' in toks: return 'READY-INTEGRATE'
    return 'UNKNOWN'
PROBES = [
    ('bare-mention-fp', '## Verdict\nLane menargetkan READY-INTEGRATE suatu hari nanti.', 'UNKNOWN'),
    ('historical-mention', '## Verdict\nNEEDS-CHANGES pada r15. Verdict round ini: READY-INTEGRATE', 'READY-INTEGRATE'),
    ('whole-line-punct-in-bold', '## Verdict\n**NEEDS-CHANGES.**', 'NEEDS-CHANGES'),
    ('unbalanced-bold', '## Verdict\n**NEEDS-CHANGES', 'NEEDS-CHANGES'),
    ('hidden-extraction-window', '## Pendahuluan\nVerdict lane READY-INTEGRATE disebut di sini tanpa heading verdict.\n\n## Ringkasan\nTidak ada verdict section.', 'UNKNOWN'),
    ('backtick-mention', '## Verdict\nIstilah `READY-INTEGRATE` hanya contoh. Verdict: NEEDS-CHANGES', 'NEEDS-CHANGES'),
    ('verdict-label', '## 0. Verdict\nVerdict: READY-INTEGRATE dengan catatan.', 'READY-INTEGRATE'),
    ('verdict-label-historical', '## Verdict\nVerdict: NEEDS-CHANGES pada r15 lalu. Verdict: READY-INTEGRATE', 'READY-INTEGRATE'),
    ('negated-whole-line', '## Verdict\nbelum READY-INTEGRATE', 'UNKNOWN'),
    ('tie-conservative', '## Verdict\nREADY-INTEGRATE\nNEEDS-CHANGES', 'NEEDS-CHANGES'),
    ('lowercase', '## Verdict\nready-integrate', 'UNKNOWN'),
    ('form-b', 'Verdict: **NEEDS-CHANGES**\nx', 'NEEDS-CHANGES'),
]
def selftest():
    results = []
    for name, txt, expect in PROBES:
        got = extract_verdict(txt)
        results.append({'probe': name, 'expected': expect, 'got': got, 'pass': got == expect,
                        'inputBytesSha256': hashlib.sha256(txt.encode()).hexdigest()})
    rv0 = {'classification':'not-required','currentSha256':'aa'*32,'path':'docs/ops/alpha.md','pinnedSha256':'aa'*32,'status':'unchanged'}
    rv1 = {'classification':'semantic','currentSha256':'cc'*32,'path':'docs/ops/beta.md','pinnedSha256':'bb'*32,'status':'digest-changed'}
    rv_digest, rv_len = dependency_set_digest([rv0, rv1])
    rv_pass = rv_digest == 'sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349' and rv_len == 548
    out = {'mode': 'selftest', 'allPass': all(r['pass'] for r in results) and rv_pass, 'probes': results,
           'canonicalDigestVectors': [{'vector':'RV-P1','expected':'sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349','got':rv_digest,'preimageBytes':rv_len,'pass':rv_pass}]}
    write_json(out)
    return 0 if out['allPass'] else 1
def universe_at(pin):
    if pin not in UNIVERSE_CACHE:
        tree = git_bytes(['git','ls-tree',pin,'docs/reviews/','--name-only']).decode('utf-8','replace').split()
        UNIVERSE_CACHE[pin] = sorted((p for p in tree if UNIVERSE_RX.match(p)), key=lambda p: p.encode('utf-8'))
    return UNIVERSE_CACHE[pin]
def extract_at(pin):
    for p in universe_at(pin):
        blob = git_bytes(['git','cat-file','blob',pin+':'+p])
        txt = blob.decode('utf-8','replace')
        write_bytes((json.dumps({'path': p, 'verdict': extract_verdict(txt), 'blobSha256': hashlib.sha256(blob).hexdigest()}) + '\n').encode('utf-8'))
    return 0
def verify(pin):
    uni = universe_at(pin)
    digest = path_set_digest(uni)
    unk = 0
    for p in uni:
        if verdict_at(pin, p) == 'UNKNOWN': unk += 1
    write_json({'mode': 'verify', 'pin': pin, 'universeCount': len(uni),
                'enumeratedInputSetDigest': digest, 'unknownCount': unk})
    return 0
def flatten_manifest(subject_block):
    docs = []
    path_group = {}
    for group in subject_block.get('dependencyGroups', []):
        for doc in group.get('documents', []):
            docs.append((group, doc))
            path_group[doc.get('path')] = group
    return docs, path_group
def resolve_positive_subject(positive_control, artifact):
    failures = []
    meta = positive_control.get('externalHistoricalSubject')
    required = {'bindingKind','registryCommit','registryPath','registryBytesSha256','subjectCandidateRevision','evaluatedIntegrationCommit','rationale'}
    if not isinstance(meta, dict):
        return None, None, None, ['positive-control-subject-binding-missing']
    missing = utf16_sorted(required - set(meta))
    unknown = utf16_sorted(set(meta) - required)
    if missing or unknown or meta.get('bindingKind') != 'external-historical-subject':
        failures.append('positive-control-subject-binding-invalid')
        return None, None, meta, failures
    if meta.get('evaluatedIntegrationCommit') != artifact.get('evaluatedIntegrationCommit'):
        failures.append('positive-control-subject-evaluatedIntegrationCommit-mismatch')
    if not COMMIT_RX.fullmatch(str(meta.get('registryCommit', ''))):
        failures.append('positive-control-subject-registryCommit-invalid')
        return None, None, meta, failures
    blob = git_bytes(['git','cat-file','blob',meta['registryCommit'] + ':' + meta.get('registryPath','')])
    if sha256_hex(blob) != meta.get('registryBytesSha256'):
        failures.append('positive-control-subject-binding-digest-mismatch')
    subject_block = extract_machine_block_text(blob.decode('utf-8'))
    if subject_block is None:
        failures.append('positive-control-subject-machine-block-missing')
    elif meta.get('subjectCandidateRevision') != subject_block.get('registryCandidateRevision'):
        failures.append('positive-control-subject-revision-mismatch')
    return blob, subject_block, meta, failures
def validate_entries(artifact, subject_block):
    failures = []
    entries = artifact.get('entries')
    manifest_docs, path_group = flatten_manifest(subject_block)
    manifest = {doc.get('path'): doc.get('blobSha256') for group, doc in manifest_docs}
    if not isinstance(entries, list):
        return ['schema-violation: entries-not-array'], {}, 0, manifest, path_group
    eval_commit = artifact.get('evaluatedIntegrationCommit')
    paths = []
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict):
            failures.append('schema-violation: entry-not-object: ' + str(i)); continue
        missing = utf16_sorted(ENTRY_FIELDS - set(entry))
        unknown = utf16_sorted(set(entry) - ENTRY_FIELDS)
        if missing or unknown:
            failures.append('schema-violation: entry-shape-mismatch: ' + str(i)); continue
        path = entry.get('path')
        paths.append(path)
        if not isinstance(path, str): failures.append('schema-violation: entry-path-type: ' + str(i))
        for field in ('pinnedSha256', 'currentSha256'):
            value = entry.get(field)
            if value is not None and not HEX64_RX.fullmatch(str(value)):
                failures.append('schema-violation: entry-digest-format: ' + str(path))
    if len(entries) != len(manifest_docs):
        failures.append('schema-violation: entries-cardinality-mismatch')
    if paths != utf16_sorted(paths):
        failures.append('schema-violation: entries-unsorted')
    if len(paths) != len(set(paths)):
        failures.append('completeness-violation: duplicate-entry-path')
    entry_paths = set(paths)
    for path in utf16_sorted(set(manifest) - entry_paths):
        failures.append('schema-violation: entries-coverage-missing: ' + path)
    for path in utf16_sorted(entry_paths - set(manifest)):
        failures.append('schema-violation: entries-coverage-extraneous: ' + path)
    decision_kind = artifact.get('decision', {}).get('kind') if isinstance(artifact.get('decision'), dict) else None
    entry_map = {}
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get('path'), str): continue
        path = entry['path']
        entry_map[path] = entry
        if path in manifest and entry.get('pinnedSha256') != manifest[path]:
            failures.append('schema-violation: entry-pinnedSha256-binding-mismatch: ' + path)
        blob = git_blob_or_none(eval_commit, path) if isinstance(eval_commit, str) else None
        actual = sha256_hex(blob) if blob is not None else None
        if entry.get('currentSha256') != actual:
            failures.append('schema-violation: entry-currentSha256-binding-mismatch: ' + path)
        status = entry.get('status')
        classification = entry.get('classification')
        if status not in {'unchanged','digest-changed','missing'}:
            failures.append('schema-violation: entry-status-unknown: ' + path)
        if classification not in {'not-required','metadata-only','semantic'}:
            failures.append('schema-violation: entry-classification-unknown: ' + path)
        if entry.get('currentSha256') is None and status != 'missing':
            failures.append('schema-violation: entry-current-null-status-mismatch: ' + path)
        if status == 'unchanged' and entry.get('pinnedSha256') != entry.get('currentSha256'):
            failures.append('schema-violation: entry-unchanged-digest-mismatch: ' + path)
        if status == 'digest-changed' and (entry.get('currentSha256') is None or entry.get('pinnedSha256') == entry.get('currentSha256')):
            failures.append('schema-violation: entry-digest-changed-consistency-mismatch: ' + path)
        if status == 'missing' and entry.get('currentSha256') is not None:
            failures.append('schema-violation: entry-missing-consistency-mismatch: ' + path)
        if status == 'unchanged' and classification != 'not-required':
            failures.append('schema-violation: entry-unchanged-classification-mismatch: ' + path)
        if status in {'digest-changed','missing'} and classification not in {'metadata-only','semantic'}:
            failures.append('schema-violation: entry-changed-classification-mismatch: ' + path)
        group = path_group.get(path, {})
        if (classification == 'metadata-only' and decision_kind == 'lane-attested' and
                group.get('dependencyGroupId') in SEMANTIC_AUTHORITY_GROUPS):
            failures.append('schema-violation: semantic-authority-metadata-only-in-lane-attested: ' + path)
    preimage_len = 0
    try:
        digest, preimage_len = dependency_set_digest(entries)
        if artifact.get('dependencySetDigest') != digest:
            failures.append('schema-violation: dependencySetDigest-mismatch')
    except (TypeError, ValueError):
        failures.append('schema-violation: dependencySetDigest-uncomputable')
    return failures, entry_map, preimage_len, manifest, path_group
def validate_family_effects(artifact, subject_block, entry_map, path_group):
    failures = []
    effects = artifact.get('familyEffects')
    family_ids = [f.get('familyId') for f in subject_block.get('familyNormalizationStates', [])]
    if not isinstance(effects, dict):
        return ['schema-violation: familyEffects-not-object']
    if set(effects) != set(family_ids):
        failures.append('schema-violation: familyEffects-key-coverage-mismatch')
    entry_paths = set(entry_map)
    semantic_changed = {p for p, e in entry_map.items() if e.get('classification') == 'semantic' and e.get('status') in {'digest-changed','missing'}}
    for family in utf16_sorted(effects):
        value = effects[family]
        if not isinstance(value, dict) or set(value) != FAMILY_EFFECT_FIELDS:
            failures.append('schema-violation: familyEffect-shape-mismatch: ' + family); continue
        if value.get('effect') not in {'unchanged','metadata-only','semantic-updated','superseded','deferred'}:
            failures.append('schema-violation: familyEffect-effect-unknown: ' + family)
        evidence = value.get('evidenceEntryPaths')
        if not isinstance(evidence, list) or not all(isinstance(p, str) for p in evidence):
            failures.append('schema-violation: familyEffect-evidence-type-mismatch: ' + family); evidence = []
        elif not set(evidence) <= entry_paths:
            failures.append('schema-violation: familyEffect-evidence-not-entry: ' + family)
        note = value.get('note')
        if note is not None and (not isinstance(note, str) or len(note) > 400):
            failures.append('schema-violation: familyEffect-note-invalid: ' + family)
        group_paths = {doc.get('path') for group in subject_block.get('dependencyGroups', [])
                       if family in group.get('affectedFamilies', []) for doc in group.get('documents', [])}
        if value.get('effect') == 'unchanged' and semantic_changed & (set(evidence) | group_paths):
            failures.append('schema-violation: familyEffect-unchanged-conflicts-semantic-entry: ' + family)
    return failures
def validate_reference_resolution_domain(block):
    result = {'artifacts': {}, 'failures': []}
    failures = result['failures']
    rse = block.get('revalidationRootSchemaExtension')
    domain = rse.get('referenceResolutionDomain') if isinstance(rse, dict) else None
    if not isinstance(domain, dict) or set(domain) != RESOLUTION_DOMAIN_FIELDS:
        failures.append('schema-violation: reference-resolution-domain-shape-mismatch')
        return result
    if domain.get('schema') != RESOLUTION_DOMAIN_SCHEMA:
        failures.append('schema-violation: reference-resolution-domain-schema-mismatch')
    if not isinstance(domain.get('resolutionDomainId'), str) or not (1 <= len(domain.get('resolutionDomainId','')) <= 160):
        failures.append('schema-violation: reference-resolution-domain-id-invalid')
    if not isinstance(domain.get('resolutionRule'), str) or not domain.get('resolutionRule'):
        failures.append('schema-violation: reference-resolution-domain-rule-invalid')
    artifacts = domain.get('artifacts')
    if not isinstance(artifacts, list):
        failures.append('schema-violation: reference-resolution-artifacts-not-array')
        return result
    for i, item in enumerate(artifacts):
        if not isinstance(item, dict) or set(item) != RESOLUTION_ARTIFACT_FIELDS:
            failures.append('schema-violation: reference-resolution-artifact-shape-mismatch: ' + str(i))
            continue
        for field in ('artifactSchema', 'role'):
            if not isinstance(item.get(field), str) or not item.get(field):
                failures.append('schema-violation: reference-resolution-artifact-' + field + '-invalid: ' + str(i))
        content_id = item.get('contentId')
        content_valid = isinstance(content_id, str) and re.fullmatch(r'sha256:[0-9a-f]{64}', content_id)
        if not content_valid:
            failures.append('schema-violation: reference-resolution-artifact-contentId-invalid: ' + str(i))
        bytes_hex = item.get('bytesHex')
        bytes_valid = isinstance(bytes_hex, str) and len(bytes_hex) % 2 == 0 and HEX_EVEN_RX.fullmatch(bytes_hex)
        if not bytes_valid:
            failures.append('schema-violation: reference-resolution-artifact-bytesHex-invalid: ' + str(i))
        if not (content_valid and bytes_valid):
            continue
        if content_id in result['artifacts']:
            failures.append('schema-violation: reference-resolution-artifact-duplicate-contentId: ' + str(i))
            continue
        result['artifacts'][content_id] = 'sha256:' + sha256_hex(bytes.fromhex(bytes_hex))
    return result
def reference_resolution_status(content_id, artifacts):
    actual = artifacts.get(content_id)
    if actual is None:
        return 'unresolvable'
    if actual != content_id:
        return 'digest-mismatch'
    return 'resolved'
def validate_decision_and_witnesses(artifact, resolution):
    failures = list(resolution.get('failures', []))
    resolution_artifacts = resolution.get('artifacts', {})
    decision = artifact.get('decision')
    if not isinstance(decision, dict) or set(decision) != DECISION_FIELDS:
        failures.append('schema-violation: decision-shape-mismatch')
        kind = None
    else:
        kind = decision.get('kind')
        if kind not in {'lane-attested','owner-ratified','owner-rejected'}:
            failures.append('schema-violation: decision-kind-unknown')
        if not isinstance(decision.get('decisionUtcMicros'), str) or not DECIMAL_RX.fullmatch(decision.get('decisionUtcMicros','')):
            failures.append('schema-violation: decisionUtcMicros-not-decimal-string')
    owner_refs = artifact.get('ownerDecisionRefs')
    if not isinstance(owner_refs, list):
        failures.append('schema-violation: ownerDecisionRefs-not-array'); owner_refs = []
    for i, ref in enumerate(owner_refs):
        if not isinstance(ref, dict) or set(ref) != OWNER_REF_FIELDS:
            failures.append('schema-violation: ownerDecisionRef-shape-mismatch: ' + str(i))
        elif not re.fullmatch(r'sha256:[0-9a-f]{64}', str(ref.get('contentId',''))):
            failures.append('schema-violation: ownerDecisionRef-contentId-invalid: ' + str(i))
        else:
            status = reference_resolution_status(ref.get('contentId'), resolution_artifacts)
            if status != 'resolved':
                failures.append('schema-violation: ownerDecisionRef-contentId-' + status + ': ' + str(i))
    witnesses = artifact.get('witnessRefs')
    if not isinstance(witnesses, list):
        failures.append('schema-violation: witnessRefs-not-array'); witnesses = []
    qualified = False
    for i, ref in enumerate(witnesses):
        if not isinstance(ref, dict) or set(ref) != WITNESS_FIELDS:
            failures.append('schema-violation: witnessRef-shape-mismatch: ' + str(i)); continue
        if ref.get('witnessKind') not in {'lane-author','independent-reviewer','owner','operator'}:
            failures.append('schema-violation: witnessRef-kind-unknown: ' + str(i))
        evidence = ref.get('evidenceRef')
        if evidence is not None and not re.fullmatch(r'sha256:[0-9a-f]{64}', str(evidence)):
            failures.append('schema-violation: witnessRef-evidenceRef-invalid: ' + str(i))
        elif evidence is not None:
            status = reference_resolution_status(evidence, resolution_artifacts)
            if status != 'resolved':
                failures.append('schema-violation: witnessRef-evidenceRef-' + status + ': ' + str(i))
        if ref.get('witnessKind') in {'owner','independent-reviewer'} and evidence is not None:
            qualified = True
    if kind in {'owner-ratified','owner-rejected'} and (not owner_refs or not qualified):
        failures.append('schema-violation: owner-decision-witness-requirement-missing')
    return failures
def validate_completeness(subject_block):
    failures = []
    pin = subject_block.get('provenancePin', {}).get('integrationCommit')
    uni = universe_at(pin)
    model = subject_block.get('completenessModel', {})
    expected_digest = model.get('enumeratedInputSetDigest', {}).get('value')
    if path_set_digest(uni) != expected_digest:
        failures.append('completeness-violation: enumerated-input-set-digest-mismatch')
    docs = []
    for group in subject_block.get('dependencyGroups', []):
        docs += [doc.get('path') for doc in group.get('documents', [])]
    doc_set = set(docs)
    for path in uni:
        if path not in doc_set:
            failures.append('completeness-violation: enumerated-universe-member-absent-from-dependencyGroups: ' + path)
    for path in docs:
        if UNIVERSE_RX.match(path or '') and path not in set(uni):
            failures.append('completeness-violation: extraneous-lane-review-entry-not-in-universe: ' + path)
    for path in utf16_sorted({p for p in docs if docs.count(p) > 1}):
        failures.append('completeness-violation: duplicate-path: ' + path)
    return failures
def lane_and_round(path, patterns):
    lane = None
    for lane_name, rx in patterns:
        if rx.search(path):
            lane = lane_name; break
    base = path.rsplit('/', 1)[-1]
    m = ROUND_RX.search(base)
    round_no = int(m.group(1)) if m else None
    if lane is None:
        lane = (base[:m.start()] if m else re.sub(r'\.md$', '', base)) + '-lane'
    return lane, round_no
def validate_state_manifest(subject_block):
    failures = []
    pin = subject_block.get('provenancePin', {}).get('integrationCommit')
    uni = universe_at(pin)
    patterns = [(x['lane'], re.compile(x['regex'])) for x in subject_block.get('completenessModel', {}).get('universe', {}).get('laneAttributionPatterns', [])]
    expected = {}
    for path in uni:
        lane, round_no = lane_and_round(path, patterns)
        entry = {'path': path, 'verdict': verdict_at(pin, path), 'round': round_no}
        expected.setdefault(lane, []).append(entry)
    for lane in expected:
        expected[lane].sort(key=lambda x: (x['round'] if x['round'] is not None else -1, x['path']))
    lanes = subject_block.get('movingLaneStates', {}).get('lanes', [])
    if {x.get('laneId') for x in lanes} != set(expected):
        failures.append('state-inconsistent-with-dependencyGroups: lane-coverage-mismatch')
    docs = []
    for group in subject_block.get('dependencyGroups', []):
        docs += [doc.get('path') for doc in group.get('documents', [])]
    doc_set = set(docs)
    for lane_obj in lanes:
        lane_id = lane_obj.get('laneId')
        got = lane_obj.get('integratedReviewsAtPin', [])
        if got != expected.get(lane_id, []):
            failures.append('state-inconsistent-with-dependencyGroups: lane ' + str(lane_id) + ' enumeration-mismatch')
        for entry in got:
            path = entry.get('path')
            if path not in doc_set:
                failures.append('state-inconsistent-with-dependencyGroups: ' + str(path) + ' absent')
            if entry.get('verdict') != verdict_at(pin, path):
                failures.append('state-inconsistent-with-dependencyGroups: verdict-mismatch ' + str(path))
    return failures
def validate_lag_window_and_root(artifact, subject_block):
    failures = []
    lag = artifact.get('lagWindow')
    if not isinstance(lag, dict):
        return ['missing required root field lagWindow']
    missing = utf16_sorted(LAG_REQUIRED_FIELDS - set(lag))
    unknown = utf16_sorted(set(lag) - LAG_KNOWN_FIELDS)
    if missing:
        failures.append('lag-window-violation: missing-required-lagWindow-field')
    for field in unknown:
        failures.append('schema-violation: unknown-lagWindow-field: ' + field)
    pin = subject_block.get('provenancePin', {}).get('integrationCommit')
    eval_commit = artifact.get('evaluatedIntegrationCommit')
    uni_pin = universe_at(pin)
    uni_eval = universe_at(eval_commit)
    if lag.get('evaluatedCommit') != eval_commit:
        failures.append('lag-window-violation: evaluatedCommit-binding-mismatch')
    pin_digest = path_set_digest(uni_pin)
    model_digest = subject_block.get('completenessModel', {}).get('enumeratedInputSetDigest', {}).get('value')
    if lag.get('pinnedUniverseDigest') != pin_digest or lag.get('pinnedUniverseDigest') != model_digest:
        failures.append('lag-window-violation: pinned-universe-digest-mismatch')
    eval_digest = path_set_digest(uni_eval)
    if lag.get('evaluatedUniverseDigest') != eval_digest:
        failures.append('lag-window-violation: evaluated-universe-digest-mismatch')
    disclosed = lag.get('addedPaths')
    if not isinstance(disclosed, list) or not all(isinstance(p, str) for p in disclosed):
        failures.append('lag-window-violation: missing-required-lagWindow-field')
        disclosed = []
    if disclosed != utf16_sorted(disclosed):
        failures.append('schema-violation: lagWindow-addedPaths-unsorted')
    expected_adds = utf16_sorted(set(uni_eval) - set(uni_pin))
    disclosed_set = set(disclosed)
    expected_set = set(expected_adds)
    for path in expected_adds:
        if path not in disclosed_set:
            failures.append('lag-window-violation: undisclosed-post-pin-addition: ' + path)
    for path in utf16_sorted(disclosed_set - expected_set):
        failures.append('lag-window-violation: disclosed-path-not-a-post-pin-addition: ' + path)
    digests = lag.get('addedPathsDigests')
    disclosure_invalid = any(f.startswith('lag-window-violation: undisclosed-post-pin-addition:') or f.startswith('lag-window-violation: disclosed-path-not-a-post-pin-addition:') for f in failures)
    if digests is not None and not disclosure_invalid:
        digest_bad = False
        if not isinstance(digests, dict) or set(digests) != disclosed_set:
            digest_bad = True
        else:
            for path, value in digests.items():
                blob = git_blob_or_none(eval_commit, path)
                if blob is None or sha256_hex(blob) != value:
                    digest_bad = True
        if digest_bad:
            failures.append('lag-window-violation: addedPathsDigests-binding-mismatch')
    lag_invalid = any(f.startswith('lag-window-violation:') for f in failures)
    root_bad = False
    root_added = artifact.get('addedPaths')
    if not isinstance(root_added, list):
        root_bad = True; root_paths = []
    else:
        root_paths = []
        for item in root_added:
            if not isinstance(item, dict) or set(item) != ROOT_ADDED_FIELDS:
                root_bad = True; continue
            path = item.get('path')
            root_paths.append(path)
            if item.get('note') != 'post-pin-addition-disclosure':
                root_bad = True
            blob = git_blob_or_none(eval_commit, path) if isinstance(path, str) else None
            if blob is None or sha256_hex(blob) != item.get('currentSha256'):
                root_bad = True
        if root_paths != utf16_sorted(root_paths) or root_paths != disclosed:
            root_bad = True
    if root_bad and not lag_invalid:
        failures.append('schema-violation: root-addedPaths-binding-mismatch')
    return failures
def validate_positive_control(block):
    result = {'pass': False, 'failures': [], 'rootFields': 0, 'entries': 0, 'familyEffects': 0,
              'dependencyPreimageBytes': 0, 'subjectBinding': None, 'triggerEvaluation': []}
    failures = result['failures']
    rse = block.get('revalidationRootSchemaExtension')
    if not isinstance(rse, dict) or not isinstance(rse.get('positiveControlLiteral'), dict):
        failures.append('positive-control-missing'); return result
    positive_control = rse['positiveControlLiteral']
    artifact = positive_control.get('validArtifact')
    if not isinstance(artifact, dict):
        failures.append('positive-control-validArtifact-missing'); return result
    result['rootFields'] = len(artifact)
    bare = find_bare_numbers(artifact)
    if bare:
        failures.append('schema-violation: bare-json-number: ' + bare[0])
    missing = utf16_sorted(ROOT_FIELDS - set(artifact))
    unknown = utf16_sorted(set(artifact) - ROOT_FIELDS)
    for field in missing:
        failures.append('missing required root field ' + field)
    for field in unknown:
        failures.append('schema-violation: unknown-root-field: ' + field)
    if missing or unknown or bare:
        return result
    if artifact.get('schema') != REVALIDATION_SCHEMA:
        failures.append('schema-violation: schema-mismatch')
    if not isinstance(artifact.get('revalidationId'), str) or not (1 <= len(artifact.get('revalidationId','')) <= 160):
        failures.append('schema-violation: revalidationId-invalid')
    if not isinstance(artifact.get('evaluatedIntegrationBranch'), str) or not artifact.get('evaluatedIntegrationBranch'):
        failures.append('schema-violation: evaluatedIntegrationBranch-invalid')
    if not isinstance(artifact.get('evaluatedIntegrationCommit'), str) or not COMMIT_RX.fullmatch(artifact.get('evaluatedIntegrationCommit','')):
        failures.append('schema-violation: evaluatedIntegrationCommit-invalid')
        return result
    if not isinstance(artifact.get('createdUtcMicros'), str) or not DECIMAL_RX.fullmatch(artifact.get('createdUtcMicros','')):
        failures.append('schema-violation: createdUtcMicros-not-decimal-string')
    subject_blob, subject_block, subject_meta, subject_failures = resolve_positive_subject(positive_control, artifact)
    failures.extend(subject_failures)
    if subject_block is None:
        return result
    result['subjectBinding'] = {k: subject_meta[k] for k in ('bindingKind','registryCommit','registryPath','registryBytesSha256','subjectCandidateRevision','evaluatedIntegrationCommit')}
    if artifact.get('registryCandidateId') != subject_block.get('registryCandidateId'):
        failures.append('schema-violation: registryCandidateId-mismatch')
    if artifact.get('registryRevision') != subject_block.get('registryCandidateRevision'):
        failures.append('schema-violation: registryRevision-mismatch')
    actual_registry_digest = 'sha256:' + sha256_hex(subject_blob)
    if artifact.get('registryContentDigest') != actual_registry_digest:
        failures.append('schema-violation: registryContentDigest-mismatch')
    entry_failures, entry_map, preimage_len, manifest, path_group = validate_entries(artifact, subject_block)
    failures.extend(entry_failures)
    result['entries'] = len(artifact.get('entries', [])) if isinstance(artifact.get('entries'), list) else 0
    result['dependencyPreimageBytes'] = preimage_len
    failures.extend(validate_family_effects(artifact, subject_block, entry_map, path_group))
    result['familyEffects'] = len(artifact.get('familyEffects', {})) if isinstance(artifact.get('familyEffects'), dict) else 0
    resolution = validate_reference_resolution_domain(block)
    failures.extend(validate_decision_and_witnesses(artifact, resolution))
    failures.extend(validate_completeness(subject_block))
    failures.extend(validate_state_manifest(subject_block))
    failures.extend(validate_lag_window_and_root(artifact, subject_block))
    triggers = []
    if any(e.get('status') == 'digest-changed' for e in entry_map.values()): triggers.append('DEPENDENCY_DIGEST_MISMATCH')
    if any(e.get('status') == 'missing' for e in entry_map.values()): triggers.append('DEPENDENCY_PATH_MISSING')
    if isinstance(artifact.get('familyEffects'), dict) and any(v.get('effect') in {'semantic-updated','superseded','deferred'} for v in artifact['familyEffects'].values() if isinstance(v, dict)):
        triggers.append('FAMILY_SEMANTIC_MOVEMENT_DECLARED')
    if isinstance(artifact.get('decision'), dict) and artifact['decision'].get('kind') == 'owner-rejected':
        triggers.append('REGISTRY_SUPERSEDED_OR_REJECTED')
    result['triggerEvaluation'] = triggers
    result['pass'] = not failures
    return result
def verify_registry(eval_commit, regpath):
    # CLI arg = frozen evaluation commit exact — TIDAK hardcoded moving integrate/keeper
    raw = open(regpath, 'rb').read()
    txt = raw.decode('utf-8')
    block = extract_machine_block_text(txt)
    if block is None:
        write_json({'mode': 'verify-registry', 'error': 'machine block not found'}); return 2
    declared = block['provenancePin']['integrationCommit']
    uni_pin = universe_at(declared)
    uni_eval = universe_at(eval_commit)
    adds = sorted(set(uni_eval) - set(uni_pin))
    disc = block.get('postPinAdditionsDisclosure', {})
    disc_paths_raw = disc.get('addedPaths', [])
    disc_paths = sorted(disc_paths_raw)
    failures = []
    if declared != block.get('closureProof', {}).get('computedAtPin'): failures.append('mixed-pin-facts')
    if disc_paths != adds: failures.append('lag-disclosure-mismatch')
    if disc_paths_raw != sorted(disc_paths_raw): failures.append('addedPaths-unsorted-mutation')
    if 'evaluatedAt' not in disc: failures.append('evaluatedAt-missing')
    elif disc.get('evaluatedAt') != eval_commit: failures.append('evaluatedAt-divergence')
    digest = path_set_digest(uni_pin)
    if digest != block['completenessModel']['enumeratedInputSetDigest']['value']: failures.append('enumeratedInputSetDigest-mismatch')
    positive = validate_positive_control(block)
    failures.extend(positive['failures'])
    out = {'mode': 'verify-registry', 'declaredPin': declared, 'evalCommit': eval_commit,
           'pinUniverse': len(uni_pin), 'evalUniverse': len(uni_eval),
           'postPinAdditions': len(adds), 'disclosed': len(disc_paths),
           'positiveControl': positive,
           'failures': failures, 'pass': not failures}
    write_json(out)
    return 0 if not failures else 1
def main():
    try:
        if len(sys.argv) >= 2 and sys.argv[1] == 'selftest': return selftest()
        if len(sys.argv) >= 3 and sys.argv[1] == 'extract': return extract_at(sys.argv[2])
        if len(sys.argv) >= 3 and sys.argv[1] == 'verify': return verify(sys.argv[2])
        if len(sys.argv) >= 4 and sys.argv[1] == 'verify-registry': return verify_registry(sys.argv[2], sys.argv[3])
        write_bytes(b'usage: executor.py selftest | extract <pin> | verify <pin> | verify-registry <evalCommit> <regpath>\n', True); return 2
    except GitFailure as e:
        out = {'error': 'git-subprocess-failed', 'command': e.args, 'exitCode': e.returncode,
               'stderr': e.stderr.decode('utf-8','replace')}
        write_json(out, True)
        return 2
if __name__ == '__main__':
    sys.exit(main())
