"""Exercise the App Hub fixture from the actual Android smoke workflow.

Run from the repository root:
    python3 tools/workflow-test/app_hub_smoke.py

Requires Bash, GNU timeout, Python 3, and PyYAML (python3 -m pip install PyYAML).
Synthetic ADB responses reproduce grouped-list scrolling, missing controls,
failed fresh captures, and a command timeout. No emulator or network is used.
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
steps = workflow['jobs']['smoke-test']['steps']
writer = next(s['run'] for s in steps if s.get('name') == 'Write test script')
script = writer.split("cat > smoke.sh <<'SCRIPT'\n", 1)[1].split('\nSCRIPT\n', 1)[0]
begin = '# ---- App Hub smoke fixture:'
end = '# ---- End App Hub smoke fixture. ----'
block = script[script.index(begin):script.index(end) + len(end)]
seen = next(line for line in script.splitlines() if line.startswith('seen()'))
gate = next(s['run'] for s in steps if s.get('name') == 'Check the emulator results')

ADB = r'''import html, json, os, pathlib, sys, time
p = pathlib.Path(os.environ['FIXTURE_DIR'])
mode = os.environ['FIXTURE_MODE']
args = sys.argv[1:]
state_file = p / 'state.json'
s = json.loads(state_file.read_text()) if state_file.exists() else {'active': False, 'page': 0, 'swipes': 0, 'captures': 0, 'remote_paths': []}
def save(): state_file.write_text(json.dumps(s))
def fail(message):
    print(message, file=sys.stderr)
    save()
    sys.exit(1)
pages = [['Family chat', 'AI Assistant', 'Documents'], ['Money', 'Gym & fitness coach'], ['Trips', 'Photo memories'], ['Connected apps', 'Browser', 'Services'], ['AI tasks']]
if mode == 'visible': pages = [['Browser', 'AI tasks']]
if mode == 'missing_browser': pages = [[x for x in page if x != 'Browser'] for page in pages]
if mode == 'missing_ai': pages = [[x for x in page if x != 'AI tasks'] for page in pages]
if mode == 'substring': pages = [['Browser settings', 'AI tasks archive']]
if args[:3] == ['shell', 'cmd', 'statusbar']:
    pass
elif args[:3] == ['shell', 'am', 'start']:
    if mode == 'launch_fail': fail('activity launch failed')
    assert 'apps_hub' in args
    s['active'] = True
    s['page'] = 0
elif args[:3] == ['shell', 'am', 'force-stop']:
    s['active'] = False
elif args[:3] == ['shell', 'rm', '-f']:
    for name in args[3:]:
        (p / 'device' / pathlib.Path(name).name).unlink(missing_ok=True)
elif args[:3] == ['shell', 'uiautomator', 'dump']:
    if not s['active']: fail('App Hub is no longer open')
    s['captures'] += 1
    s['remote_paths'].append(args[-1])
    if mode == 'dump_fail': fail('fresh hierarchy generation failed')
    if mode == 'capture_timeout':
        save()
        time.sleep(3)
    labels = pages[s['page']] if mode == 'wrong_screen' else ['App Hub', *pages[s['page']]]
    xml = '<hierarchy>' + ''.join('<node text="' + html.escape(x, quote=True) + '"/>' for x in labels) + '</hierarchy>'
    if mode == 'malformed_xml': xml = '<hierarchy><node text="Browser"/><node text="AI tasks"/>'
    (p / 'device' / pathlib.Path(args[-1]).name).write_text(xml)
elif args[:3] == ['shell', 'screencap', '-p']:
    (p / 'device' / pathlib.Path(args[-1]).name).write_bytes(b'fixture screenshot')
elif args[0] == 'pull':
    target = pathlib.Path(args[-1])
    source = p / 'device' / pathlib.Path(args[1]).name
    if args[1].endswith('.xml'):
        if mode == 'partial_pull':
            target.write_text('<hierarchy><node text="Browser"/><node text="AI tasks"/>')
            fail('partial download failed')
        if mode == 'empty_pull': target.write_text('')
        elif source.exists(): target.write_bytes(source.read_bytes())
        else: fail('no fresh device hierarchy')
    else:
        target.write_bytes(source.read_bytes())
elif args[:3] == ['shell', 'input', 'swipe']:
    if not s['active']: fail('cannot scroll a stopped activity')
    s['swipes'] += 1
    if mode == 'scroll_fail': fail('scroll command failed')
    s['page'] = min(s['page'] + 1, len(pages) - 1)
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
    ('visible', {'browser': 'PASS', 'AI tasks': 'PASS'}),
    ('scrolled', {'browser': 'PASS', 'AI tasks': 'PASS'}),
    ('missing_browser', {'browser': 'FAIL', 'AI tasks': 'PASS'}),
    ('missing_ai', {'browser': 'PASS', 'AI tasks': 'FAIL'}),
    ('substring', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('wrong_screen', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('dump_fail', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('partial_pull', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('empty_pull', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('malformed_xml', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('scroll_fail', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('launch_fail', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
    ('capture_timeout', {'browser': 'FAIL', 'AI tasks': 'FAIL'}),
]
for mode, expected in cases:
    with tempfile.TemporaryDirectory(prefix='hub-smoke-') as temp:
        p = Path(temp)
        (p / 'shots').mkdir()
        (p / 'bin').mkdir()
        (p / 'device').mkdir()
        stale = '<hierarchy><node text="Browser"/><node text="AI tasks"/></hierarchy>'
        (p / 'device/ui.xml').write_text(stale)
        for name in ('sa_hub_browser', 'sa_hub_ai_tasks'):
            (p / f'shots/{name}.xml').write_text(stale)
        # Isolate this fixture's contribution to the unchanged minimum-count gate.
        (p / 'shots/checks.txt').write_text(''.join(f'CHECK other fixture {n}: PASS\n' for n in range(88)))
        (p / 'bin/adb').write_text('#!' + sys.executable + '\n' + ADB)
        (p / 'bin/adb').chmod(0o755)
        (p / 'bin/sleep').write_text('#!/bin/sh\nexit 0\n')
        (p / 'bin/sleep').chmod(0o755)
        env = {**os.environ, 'PATH': str(p / 'bin') + ':' + os.environ['PATH'],
               'FIXTURE_DIR': str(p), 'FIXTURE_MODE': mode}
        # Exercise GNU timeout itself without making the regression suite wait 30 seconds.
        tested = block.replace('30s', '1s') if mode == 'capture_timeout' else block
        shell = 'PKG=com.familyhub.app\nSW=320\nSH=640\n' + seen + '\n' + tested
        ran = subprocess.run(['bash'], input=shell, cwd=p, env=env, text=True, capture_output=True, timeout=120)
        assert ran.returncode == 0, (mode, ran.stdout, ran.stderr)
        report = (p / 'shots/checks.txt').read_text()
        for label, result in expected.items():
            description = 'the browser' if label == 'browser' else label
            check = f'CHECK apps: hub lists {description}: {result}'
            assert report.splitlines().count(check) == 1, (mode, report)
        assert len(report.splitlines()) == 90, (mode, report)
        checked = subprocess.run(['bash'], input=gate, cwd=p, env=env, text=True, capture_output=True)
        assert (checked.returncode == 0) == all(v == 'PASS' for v in expected.values()), (mode, checked.stdout)
        state = json.loads((p / 'state.json').read_text())
        assert not state['active'], (mode, state)
        assert state['swipes'] <= 16 and state['captures'] <= 18, (mode, state)
        assert len(state['remote_paths']) == len(set(state['remote_paths'])), (mode, state)
        if mode == 'scrolled': assert state['swipes'] == 4, state
        assert not list((p / 'shots').glob('*.pending.*')), mode
        if mode in ('dump_fail', 'partial_pull', 'empty_pull', 'malformed_xml', 'capture_timeout'):
            assert not list((p / 'shots').glob('sa_hub_*.xml')), mode
        print(f'PASS {mode}: actual App Hub fixture + unchanged full-smoke result gate', flush=True)
print('ALL PASSED: 13 App Hub fixtures; Bash syntax for every run block and generated smoke script')
