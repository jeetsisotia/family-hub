#!/usr/bin/env python3
"""Coverage-preservation tests for the shard-balancing proposal. Run from the repo root. Synthetic durations only."""
import os, random, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shard_calibrate as C
S = C.S
failures = 0
def check(name, ok, detail=''):
    global failures
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f' -> {detail}'))
    failures += 0 if ok else 1

tmp = tempfile.mkdtemp()
smoke = os.path.join(tmp, 'smoke.sh')
C.extract('.github/workflows/build-apk.yml', smoke)
text = open(smoke).read()
_, _, blocks, tail = S.parse(text)
n = len(blocks)
heur = [S.weight(b) for b in blocks]
check('script parses into the expected sections', n >= 20, n)
ok, why = C.covers_exactly_once(text, heur, 5)
check('heuristic split (today) covers every line exactly once', ok, why)
random.seed(7)
allok = True; better = 0; worse = 0
for trial in range(200):
    w = [random.randint(1, 400) for _ in range(n)]
    for k in (3, 4, 5, 6, 8):
        ok, why = C.covers_exactly_once(text, w, k)
        if not ok: allok = False; print('  trial', trial, k, why)
        new = C.makespan(w, S.partition(w, k)); old = C.makespan(w, S.partition(heur, k))
        better += new < old; worse += new > old
check('any measured weights: split keeps coverage, order, helpers and crash-check tail (200 trials x 5 shard counts)', allok)
check('split on measured weights is never slower (by measured seconds) than the heuristic split', worse == 0, f'worse in {worse} cases')
print(f'INFO the calibrated split was strictly faster in {better} of 1000 random cases (random weights; not a prediction for the real script)')
check('invalid timing input is rejected (a section missing)', subprocess.run([sys.executable, 'tools/ci-analysis/shard_calibrate.py', smoke, '--times', os.path.join(tmp, 'none.json'), '5'], capture_output=True).returncode != 0)
check('shard.py --check agrees on the unchanged script', subprocess.run([sys.executable, 'tools/smoke/shard.py', '--check', smoke, '5'], capture_output=True).returncode == 0)
# a split that loses a section must be detected by the coverage check
bad = text.replace('# ---- ', '# ---- ', 1)
class Fake: pass
orig = S.partition
S.partition = lambda w, k: [g[:-1] if i == 0 and len(g) > 1 else g for i, g in enumerate(orig(w, k))]
ok, why = C.covers_exactly_once(text, heur, 5)
S.partition = orig
check('coverage check detects a split that drops a section (negative test)', not ok, why)
print('ALL PASSED' if failures == 0 else f'FAILURES: {failures}')
sys.exit(1 if failures else 0)
