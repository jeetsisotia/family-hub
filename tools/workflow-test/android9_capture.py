"""Exercise Android 9 capture retries and the workflow's named-result gate.

Run from the repository root:
    python3 tools/workflow-test/android9_capture.py

Requires Bash, Python 3, and PyYAML (python3 -m pip install PyYAML).
The generated workflow script runs against synthetic ADB responses; no Android
SDK, emulator, network, production account, or application data is used.
"""

from pathlib import Path
import json
import os
import subprocess
import sys
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
workflow = yaml.safe_load((ROOT / '.github/workflows/build-apk.yml').read_text())
steps = workflow['jobs']['android9-check']['steps']
writer = next(s['run'] for s in steps if s.get('name') == 'Write test script')
script = writer.split("cat > a9.sh <<'SCRIPT'\n", 1)[1].split('\nSCRIPT\n', 1)[0]
gate = next(s['run'] for s in steps if s.get('name') == 'Check Android 9 results')

ADB = r'''import json, os, pathlib, sys
p = pathlib.Path(os.environ['FIXTURE_DIR'])
args = sys.argv[1:]
state_file = p / 'state.json'
s = json.loads(state_file.read_text()) if state_file.exists() else {'route': 'launch', 'attempts': {}, 'pulls': {}}
mode = os.environ['FIXTURE_MODE']
def save(): state_file.write_text(json.dumps(s))
def fail(message):
    print(message, file=sys.stderr)
    save()
    sys.exit(1)
if args[:2] == ['shell', 'getprop']:
    print('9' if args[-1] == 'ro.build.version.release' else '28')
elif args[0] == 'install':
    print('Success')
elif args[0] == 'logcat':
    if '-d' in args: print('No app crash in fixture')
elif args[:3] == ['shell', 'am', 'start']:
    s['route'] = args[args.index('route') + 1] if 'route' in args else 'launch'
elif args[:3] == ['shell', 'am', 'force-stop']:
    s['route'] = 'stopped'
elif args[:3] == ['shell', 'wm', 'size']:
    print('Physical size: 320x640')
elif args[:3] == ['shell', 'input', 'swipe']:
    pass
elif args[:3] == ['shell', 'rm', '-f']:
    if args[-1] == '/sdcard/ui.xml':
        if s['route'] == 'home' and mode == 'cleanup_fail': fail('device cleanup failed')
        (p / 'device.xml').unlink(missing_ok=True)
elif args[:3] == ['shell', 'uiautomator', 'dump']:
    route = s['route']
    s['attempts'][route] = s['attempts'].get(route, 0) + 1
    n = s['attempts'][route]
    if route == 'home' and (mode == 'dump_fail' or (mode == 'dump_once' and n == 1)):
        fail('uiautomator failed to produce fresh hierarchy')
    labels = {'launch': 'Continue with Google', 'home': 'Search or ask...', 'settle': 'Shared spending',
              'import': 'Paste SMS', 'update_available': 'Download update', 'sync_offline': 'changes will sync'}
    label = 'Wrong screen' if route == 'home' and mode == 'wrong_screen' else labels.get(route, route)
    (p / 'device.xml').write_text('<hierarchy><node text="' + label + '"/></hierarchy>')
elif args[0] == 'pull':
    target = pathlib.Path(args[-1])
    if args[1] == '/sdcard/ui.xml':
        route = s['route']
        s['pulls'][route] = s['pulls'].get(route, 0) + 1
        n = s['pulls'][route]
        if route == 'home' and (mode == 'pull_fail' or (mode == 'pull_once' and n == 1)):
            target.write_text('<hierarchy><node text="Search or ask..."')
            fail('adb pull failed after a partial download')
        if route == 'home' and mode == 'empty_pull': target.write_text('')
        elif (p / 'device.xml').exists(): target.write_bytes((p / 'device.xml').read_bytes())
        else: fail('device hierarchy file missing')
    else:
        target.write_bytes(b'fixture screenshot')
elif args[:3] == ['shell', 'screencap', '-p']:
    pass
else:
    fail('Unexpected adb call: ' + repr(args))
save()
'''

for job in workflow['jobs'].values():
    for step in job.get('steps', []):
        if 'run' in step:
            checked = subprocess.run(['bash', '-n'], input=step['run'], text=True, capture_output=True)
            assert checked.returncode == 0, (step.get('name'), checked.stderr)
assert subprocess.run(['bash', '-n'], input=script, text=True, capture_output=True).returncode == 0

cases = [
    ('success', True, 1),
    ('dump_once', True, 2),
    ('pull_once', True, 2),
    ('dump_fail', False, 3),
    ('pull_fail', False, 3),
    ('empty_pull', False, 3),
    ('cleanup_fail', False, 0),
    ('wrong_screen', False, 1),
]
for mode, should_pass, attempts in cases:
    with tempfile.TemporaryDirectory(prefix='a9-capture-') as temp:
        p = Path(temp)
        (p / 'a9').mkdir()
        (p / 'bin').mkdir()
        # A previous successful capture must never let a failed fresh capture pass.
        (p / 'a9/r_home.xml').write_text('<hierarchy><node text="Search or ask..."/></hierarchy>')
        (p / 'device.xml').write_text('<hierarchy><node text="Search or ask..."/></hierarchy>')
        (p / 'bin/adb').write_text('#!' + sys.executable + '\n' + ADB)
        (p / 'bin/adb').chmod(0o755)
        (p / 'bin/sleep').write_text('#!/bin/sh\nexit 0\n')
        (p / 'bin/sleep').chmod(0o755)
        env = {**os.environ, 'PATH': str(p / 'bin') + ':' + os.environ['PATH'],
               'FIXTURE_DIR': str(p), 'FIXTURE_MODE': mode}
        ran = subprocess.run(['bash'], input=script, cwd=p, env=env, text=True, capture_output=True)
        assert ran.returncode == 0, (mode, ran.stdout, ran.stderr)
        checked = subprocess.run(['bash'], input=gate, cwd=p, env=env, text=True, capture_output=True)
        assert (checked.returncode == 0) == should_pass, (mode, checked.stdout, checked.stderr)
        state = json.loads((p / 'state.json').read_text())
        assert state['attempts'].get('home', 0) == attempts, (mode, state)
        report = (p / 'a9/checks.txt').read_text()
        expected_home = 'PASS' if should_pass else 'FAIL'
        assert f'CHECK Android 9: home: {expected_home}\n' in report, (mode, report)
        assert len(report.splitlines()) == 8, (mode, report)
        assert not list((p / 'a9').glob('*.pending')), mode
        if mode in ('dump_fail', 'pull_fail', 'empty_pull', 'cleanup_fail'):
            assert not (p / 'a9/r_home.xml').exists(), mode
        diagnostics = (p / 'a9/r_home.capture.log').read_text()
        if mode.startswith('dump_'): assert 'uiautomator failed' in diagnostics
        if mode.startswith('pull_'): assert 'partial download' in diagnostics
        if mode == 'cleanup_fail': assert 'device cleanup failed' in diagnostics
        assert diagnostics.count('Hierarchy capture attempt') == (3 if mode == 'cleanup_fail' else attempts)
        print(f'PASS {mode}: actual generated script + unchanged named-result gate')
print('ALL PASSED: 8 device fixtures; Bash syntax for every workflow run block and generated Android 9 script')
