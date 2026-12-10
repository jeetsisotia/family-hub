"""Guard the parallel emulator smoke shards (run from the repository root).

    python3 tools/workflow-test/smoke_shards.py

Extracts the real smoke script from build-apk.yml, splits it with tools/smoke/shard.py, and checks that
every shard is valid Bash, that together the shards run every line of the script exactly once, that the
workflow's matrix and shard count agree, that smoke-gate still applies the minimum-count gate, and that
publishing waits for every shard and for the gate. Needs Python 3 and PyYAML; no emulator or network.
"""
from pathlib import Path
import subprocess
import sys
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/smoke'))
import shard  # noqa: E402

wf = yaml.safe_load((ROOT / '.github/workflows/build-apk.yml').read_text())
smoke = wf['jobs']['smoke-test']
count = len(smoke['strategy']['matrix']['shard'])
assert smoke['strategy']['matrix']['shard'] == list(range(1, count + 1)), 'matrix must be 1..N'
assert smoke['strategy'].get('fail-fast') is False
steps = {s.get('name'): s for s in smoke['steps']}
writer = steps['Write test script']['run']
script = writer.split("cat > smoke.sh <<'SCRIPT'\n", 1)[1].split('\nSCRIPT\n', 1)[0] + '\n'
select = steps['Select this shard of the script']['run']
assert f'smoke.sh {count}' in select and '${{ matrix.shard }} %d' % count in select, 'shard count in the workflow differs from the matrix'
assert steps['Run app on emulator']['with']['script'] == './shard.sh'

with tempfile.TemporaryDirectory() as d:
    path = Path(d) / 'smoke.sh'
    path.write_text(script)
    out = subprocess.run([sys.executable, str(ROOT / 'tools/smoke/shard.py'), '--check', str(path), str(count)],
                         capture_output=True, text=True)
    assert out.returncode == 0, out.stdout + out.stderr
    print(out.stdout.strip())
    for i in range(1, count + 1):
        text, groups = shard.shard(script, i, count)
        assert groups == count, f'script only splits into {groups} sections-groups; lower the shard count'
        assert text.startswith('#!/bin/bash'), i
        assert 'RESULT: NO CRASH' in text, i
        (Path(d) / f's{i}.sh').write_text(text)
        subprocess.run(['bash', '-n', str(Path(d) / f's{i}.sh')], check=True)

gate = wf['jobs']['smoke-gate']
assert gate['needs'] == 'smoke-test'
gate_run = next(s['run'] for s in gate['steps'] if s.get('name') == 'Check the emulator results')
assert '-ge 90' in gate_run and '"$fail" -eq 0' in gate_run
assert f'-eq {count} ]' in next(s['run'] for s in gate['steps'] if s.get('name') == 'Combine the shard reports')
publish = wf['jobs']['publish-release']
assert {'smoke-test', 'smoke-gate', 'upgrade-check'} <= set(publish['needs'])
assert "needs.smoke-gate.result == 'success'" in publish['if']
print(f'ALL PASSED: {count} smoke shards cover the script once, gate and publish rules intact')
