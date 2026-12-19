#!/usr/bin/env python3
# cross-design-artifact-registry canonical extraction executor v5.3 — COMMITTED, executable
# usage: python executor.py selftest                          -> embedded probes, JSON results
#        python executor.py extract <pin-commit>              -> JSONL verdicts per universe member
#        python executor.py verify <pin-commit>               -> universe digest + unknown count
#        python executor.py verify-registry <evalCommit> <regpath> -> pin coherence + lag disclosure byte-equality, FAIL nonzero on violation
import json, re, subprocess, hashlib, sys
NEG_CUES = ['belum ', 'tidak ', 'bukan ', 'not ', 'non-', 'no longer', 'belum pernah', 'bukanlah ']
HIST_RX = re.compile(r'\br\d+\b|round\s*\d+|sebelumnya|terdahulu|was\b|previously|historis|lalu\b', re.I)
TOKEN_RX = re.compile(r'\b(READY-INTEGRATE|NEEDS-CHANGES)\b')
WHOLE_LINE_RX = re.compile(r'^\s*(?:[-*]\s*)?(?:\*\*|__)?(READY-INTEGRATE|NEEDS-CHANGES)[.:]?(?:\*\*|__)?\s*[.:]?\s*$')
UNIVERSE_RX = re.compile(r'^docs/reviews/[a-z0-9-]*independent-review[a-z0-9-]*\.md$')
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
    out = {'mode': 'selftest', 'allPass': all(r['pass'] for r in results), 'probes': results}
    print(json.dumps(out, indent=1))
    return 0 if out['allPass'] else 1
def universe_at(pin):
    tree = git_bytes(['git','ls-tree',pin,'docs/reviews/','--name-only']).decode('utf-8','replace').split()
    return sorted(p for p in tree if UNIVERSE_RX.match(p))
def extract_at(pin):
    for p in universe_at(pin):
        blob = git_bytes(['git','cat-file','blob',pin+':'+p])
        txt = blob.decode('utf-8','replace')
        print(json.dumps({'path': p, 'verdict': extract_verdict(txt), 'blobSha256': hashlib.sha256(blob).hexdigest()}))
    return 0
def verify(pin):
    uni = universe_at(pin)
    digest = hashlib.sha256(''.join(p + '\n' for p in uni).encode()).hexdigest()
    unk = 0
    for p in uni:
        blob = git_bytes(['git','cat-file','blob',pin+':'+p])
        if extract_verdict(blob.decode('utf-8','replace')) == 'UNKNOWN': unk += 1
    print(json.dumps({'mode': 'verify', 'pin': pin, 'universeCount': len(uni),
                      'enumeratedInputSetDigest': digest, 'unknownCount': unk}, indent=1))
    return 0
def verify_registry(eval_commit, regpath):
    # CLI arg = frozen evaluation commit exact — TIDAK hardcoded moving integrate/keeper
    txt = open(regpath, encoding='utf-8').read()
    BT = chr(96) * 3
    m = re.search(BT + r'json\n(\{\n  "schema": "cross-design-artifact-registry-currency\.v3".*?\n\})\n' + BT, txt, re.S)
    if not m:
        print(json.dumps({'mode': 'verify-registry', 'error': 'machine block not found'})); return 2
    block = json.loads(m.group(1))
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
    digest = hashlib.sha256(''.join(p + '\n' for p in uni_pin).encode()).hexdigest()
    if digest != block['completenessModel']['enumeratedInputSetDigest']['value']: failures.append('enumeratedInputSetDigest-mismatch')
    out = {'mode': 'verify-registry', 'declaredPin': declared, 'evalCommit': eval_commit,
           'pinUniverse': len(uni_pin), 'evalUniverse': len(uni_eval),
           'postPinAdditions': len(adds), 'disclosed': len(disc_paths),
           'failures': failures, 'pass': not failures}
    print(json.dumps(out, indent=1))
    return 0 if not failures else 1
def main():
    try:
        if len(sys.argv) >= 2 and sys.argv[1] == 'selftest': return selftest()
        if len(sys.argv) >= 3 and sys.argv[1] == 'extract': return extract_at(sys.argv[2])
        if len(sys.argv) >= 3 and sys.argv[1] == 'verify': return verify(sys.argv[2])
        if len(sys.argv) >= 4 and sys.argv[1] == 'verify-registry': return verify_registry(sys.argv[2], sys.argv[3])
        print('usage: executor.py selftest | extract <pin> | verify <pin> | verify-registry <evalCommit> <regpath>', file=sys.stderr); return 2
    except GitFailure as e:
        out = {'error': 'git-subprocess-failed', 'command': e.args, 'exitCode': e.returncode,
               'stderr': e.stderr.decode('utf-8','replace')}
        print(json.dumps(out, indent=1), file=sys.stderr)
        return 2
if __name__ == '__main__':
    sys.exit(main())
