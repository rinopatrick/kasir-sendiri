#!/usr/bin/env python3
# Round-26 propagation scan evidence utility. Non-authoritative evidence copy; scans exact byte-decoded text surfaces.
import json, hashlib, sys
from pathlib import Path

TARGETS = [
    'docs/ops/cross-design-artifact-registry-v1-2026-12.md',
    'docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md',
    'docs/reviews/ws03-r4-amendment-review-2026-12.md',
]
EXPECTED_TITLES = {
    'docs/ops/cross-design-artifact-registry-v1-2026-12.md': '# Registry artifact lintas-desain v1 — amendment candidate R4, koreksi R14',
    'docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md': '# Rekonsiliasi lintas-desain WS-03 — koreksi R14',
    'docs/reviews/ws03-r4-amendment-review-2026-12.md': '# Review/self-audit amendment candidate koreksi R14 — 2026-12',
}
FORBIDDEN = [
    'misal r11',
    '`misal r11`',
    'Sweep R22 sungguhan executable embedded-executor verified',
    'transcript committed-blob',
    'presence-rejected',
    'presence rejected',
    'tidak legitimate',
    'verify-registry <pin>',
    '<pin> <regpath>',
    'grammarVersion": "v5.2"',
    'proofSignature',
    '586a582a2abaca803d974afba741c9ffc0d275dc924233234ccb00ee16cbc24b',
    '20348e82519ea56a5b828cd03335be69589d07f3b7904257bf1064e3c1394883',
    '0c24a5ee09acfd3a78dba2f95fd91ddd3c6c22979bf611893824c6c9031062cd',
]
REQUIRED_REGISTRY = [
    'c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed',
    'evaluatedAt-missing',
    'schema-violation: root-addedPaths-binding-mismatch',
    'authority-ref: revalidationRootSchemaExtension.truthTable2x2',
    'exactlyOneValidCombination',
    'referenceResolutionDomain',
    'schema-violation: ownerDecisionRef-contentId-unresolvable: <index>',
    'schema-violation: witnessRef-evidenceRef-digest-mismatch: <index>',
    'CORRECTION ATTEMPTED NOT_CONFIRMED',
]
REQUIRED_COMPANIONS = [
    '## Addendum propagation R26',
    '## Addendum propagation R27',
    '## Addendum propagation R28',
]
EXACT_REGISTRY_COUNTS = {
    'Lane 28 tetap hard-blocked': 4,
}

def meta(path):
    b = Path(path).read_bytes()
    return {'path': path, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}

def main():
    files = []
    all_pass = True
    for path in TARGETS:
        raw = Path(path).read_bytes()
        text = raw.decode('utf-8')
        first = text.splitlines()[0] if text.splitlines() else ''
        forbidden_counts = {s: text.count(s) for s in FORBIDDEN}
        required_counts = {}
        exact_counts = {}
        exact_ok = True
        if path == TARGETS[0]:
            required_counts = {s: text.count(s) for s in REQUIRED_REGISTRY}
            required_ok = all(v > 0 for v in required_counts.values())
            exact_counts = {s: text.count(s) for s in EXACT_REGISTRY_COUNTS}
            exact_ok = all(text.count(s) == expected for s, expected in EXACT_REGISTRY_COUNTS.items())
        else:
            required_counts = {s: text.count(s) for s in REQUIRED_COMPANIONS}
            required_ok = all(v == 1 for v in required_counts.values())
        title_ok = first == EXPECTED_TITLES[path]
        forbidden_ok = all(v == 0 for v in forbidden_counts.values())
        passed = title_ok and forbidden_ok and required_ok and exact_ok
        all_pass = all_pass and passed
        files.append({
            'path': path,
            'bytes': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(),
            'title': first,
            'titleExpected': EXPECTED_TITLES[path],
            'titlePass': title_ok,
            'forbiddenCounts': forbidden_counts,
            'forbiddenPass': forbidden_ok,
            'requiredCounts': required_counts,
            'requiredPass': required_ok,
            'exactCounts': exact_counts,
            'exactPass': exact_ok,
            'pass': passed,
        })
    out = {
        'scanVersion': 'ws03-propagation-scan.v3',
        'countUnit': 'non-overlapping exact UTF-8 string occurrences per decoded file; title check is byte-exact first line equality after UTF-8 decode; exactCounts require exact equality while requiredCounts are presence checks for registry and exact-one checks for companions',
        'regex': 'not used — all patterns are exact literal strings; forbidden literals are scanned with str.count',
        'exemptions': [
            'historical round labels R4..R13 in addenda/ledger prose are allowed; this scan does not count generic round labels',
            'no exemption permits the exact false claim, stale transcript phrase, stale CLI shape, stale executor digest, presence-rejection wording, or misal r11 literal'
        ],
        'inputs': [meta(p) for p in TARGETS],
        'files': files,
        'allPass': all_pass,
    }
    sys.stdout.buffer.write((json.dumps(out, indent=2, ensure_ascii=True) + '\n').encode('ascii'))
    return 0 if all_pass else 1

if __name__ == '__main__':
    raise SystemExit(main())
