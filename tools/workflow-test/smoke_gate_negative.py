"""Negative tests for the smoke gate and the publish condition (run from the repository root).

    python3 tools/workflow-test/smoke_gate_negative.py

Runs the real smoke-gate shell steps from build-apk.yml against synthetic shard reports (missing,
duplicate, failed, too few) and evaluates the real publish-release `if` for every combination of
success/failure/cancelled/skipped upstream results. Needs Python 3 and PyYAML; no network.
"""
from itertools import product
from pathlib import Path
import re
import subprocess
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
wf = yaml.safe_load((ROOT / '.github/workflows/build-apk.yml').read_text())
gate = wf['jobs']['smoke-gate']['steps']
combine = next(s['run'] for s in gate if s.get('name') == 'Combine the shard reports')
check = next(s['run'] for s in gate if s.get('name') == 'Check the emulator results')
count = len(wf['jobs']['smoke-test']['strategy']['matrix']['shard'])


def run_gate(shards):
    """shards: {number: [report lines]} -> True when both gate steps pass."""
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        for n, lines in shards.items():
            p = d / f'parts/smoke-test-results-{n}'
            p.mkdir(parents=True)
            (p / 'checks.txt').write_text(''.join(l + '\n' for l in lines))
        for script in (combine, check):
            if subprocess.run(['bash', '-c', 'set -e\n' + script], cwd=d, capture_output=True).returncode:
                return False
        return True


def good(n, size=20):
    return [f'CHECK shard {n} item {i}: PASS' for i in range(size)]


ok = {n: good(n) for n in range(1, count + 1)}
assert run_gate(ok), 'a complete clean set of reports must pass'
missing = {n: v for n, v in ok.items() if n != 3}
assert not run_gate(missing), 'a missing shard report must fail'
empty = {**ok, 2: []}
assert not run_gate(empty), 'an empty shard report must fail'
dup = {**ok, 2: ok[2] + [ok[1][0]]}
assert not run_gate(dup), 'a check repeated across shards must fail'
failed = {**ok, 4: ok[4] + ['CHECK shard 4 broken: FAIL']}
assert not run_gate(failed), 'a failed check must fail'
few = {n: good(n, 3) for n in range(1, count + 1)}
assert not run_gate(few), 'fewer than 90 passes must fail'
extra = {**ok, count + 1: good(count + 1)}
assert not run_gate(extra), 'an unexpected extra report must fail'

cond = wf['jobs']['publish-release']['if'].strip()
cond = re.sub(r'^\$\{\{|\}\}$', '', cond).strip()


def publishes(smoke, gate_, upgrade, event='workflow_dispatch', publish=True, ref='refs/heads/main'):
    env = {'smoke-test': smoke, 'smoke-gate': gate_, 'upgrade-check': upgrade}
    e = cond.replace('&&', ' and ').replace('||', ' or ')
    e = e.replace('!cancelled()', 'True').replace('github.event_name', repr(event))
    e = e.replace('inputs.publish_release', repr(publish)).replace('github.ref', repr(ref))
    e = re.sub(r'needs\.([a-z-]+)\.result', lambda m: repr(env[m.group(1)]), e)
    return bool(eval(e, {'__builtins__': {}}))


states = ['success', 'failure', 'cancelled', 'skipped']
for smoke, gate_, up in product(states, repeat=3):
    expect = (smoke, gate_, up) == ('success', 'success', 'success')
    assert publishes(smoke, gate_, up) == expect, (smoke, gate_, up)
assert not publishes('success', 'success', 'success', publish=False)
assert not publishes('success', 'success', 'success', ref='refs/heads/ci/x')
assert not publishes('success', 'success', 'success', event='push')
print(f'ALL PASSED: 7 gate cases and {len(states) ** 3 + 3} publish cases')
