"""Exercise the App Hub fixture from the actual Android smoke workflow.

Run from the repository root:
    python3 tools/workflow-test/app_hub_smoke.py

Requires Bash, GNU timeout, Python 3, and PyYAML (python3 -m pip install PyYAML).
Synthetic ADB responses reproduce grouped-list scrolling, search, missing controls,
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
gate = next(s['run'] for s in workflow['jobs']['smoke-gate']['steps'] if s.get('name') == 'Check the emulator results')

ADB = r'''import html, json, os, pathlib, sys, time
p = pathlib.Path(os.environ['FIXTURE_DIR'])
mode = os.environ['FIXTURE_MODE']
args = sys.argv[1:]
state_file = p / 'state.json'
s = json.loads(state_file.read_text()) if state_file.exists() else {'active': False, 'page': 0, 'swipes': 0, 'captures': 0, 'remote_paths': [], 'query': '', 'focused': False}
def save(): state_file.write_text(json.dumps(s))
def fail(message):
    print(message, file=sys.stderr)
    save()
    sys.exit(1)
pages = [['Finance']]
if mode == 'scrolled': pages = [['Family chat'], ['Money'], ['Finance']]
if mode == 'missing_finance': pages = [['Money']]
if mode == 'substring': pages = [['Finance reports']]
if args[:3] == ['shell', 'cmd', 'statusbar']:
    pass
elif args[:3] == ['shell', 'am', 'start']:
    if mode == 'launch_fail': fail('activity launch failed')
    assert 'apps_hub' in args
    s['active'] = True
    s['page'] = 0
    s['query'] = ''
    s['focused'] = False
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
    labels = pages[s['page']]
    if s['query']:
        labels = {
            'missing_browser': ['Other result'],
            'substring': ['Browser settings'],
            'scroll_fail': ['Other result'],
        }.get(mode, ['Browser'])
    package = 'android' if mode == 'wrong_screen' else 'com.familyhub.app'
    xml = '<hierarchy>'
    if mode != 'missing_search':
        xml += f'<node class="android.widget.EditText" package="{package}" bounds="[0,0][100,20]"/>'
    xml += ''.join(f'<node text="{html.escape(x, quote=True)}" package="{package}"/>' for x in labels)
    if mode != 'malformed_xml': xml += '</hierarchy>'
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
elif args[:3] == ['shell', 'input', 'tap']:
    assert s['active'] and args[3:] == ['50', '10']
    s['focused'] = True
elif args[:3] == ['shell', 'input', 'text']:
    assert s['active'] and s['focused'] and args[3:] == ['Browser']
    s['query'] = args[3]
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
    ('visible', 'PASS', 'PASS'),
    ('scrolled', 'PASS', 'PASS'),
    ('missing_browser', 'PASS', 'FAIL'),
    ('missing_finance', 'FAIL', 'PASS'),
    ('missing_search', 'PASS', 'FAIL'),
    ('substring', 'FAIL', 'FAIL'),
    ('wrong_screen', 'FAIL', 'FAIL'),
    ('dump_fail', 'FAIL', 'FAIL'),
    ('partial_pull', 'FAIL', 'FAIL'),
    ('empty_pull', 'FAIL', 'FAIL'),
    ('malformed_xml', 'FAIL', 'FAIL'),
    ('scroll_fail', 'PASS', 'FAIL'),
    ('capture_timeout', 'FAIL', 'FAIL'),
]
for mode, finance, browser in cases:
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
        assert report.splitlines().count(f'CHECK apps: hub lists the library from its first section: {finance}') == 1, (mode, report)
        assert report.splitlines().count(f'CHECK apps: hub lists the browser: {browser}') == 1, (mode, report)
        assert len(report.splitlines()) == 90, (mode, report)
        checked = subprocess.run(['bash'], input=gate, cwd=p, env=env, text=True, capture_output=True)
        assert (checked.returncode == 0) == (finance == browser == 'PASS'), (mode, checked.stdout)
        state = json.loads((p / 'state.json').read_text())
        assert not state['active'], (mode, state)
        assert state['swipes'] <= 16 and state['captures'] <= 19, (mode, state)
        assert len(state['remote_paths']) == len(set(state['remote_paths'])), (mode, state)
        if mode == 'scrolled': assert state['swipes'] == 2, state
        assert not list((p / 'shots').glob('*.pending.*')), mode
        if mode in ('dump_fail', 'partial_pull', 'empty_pull', 'malformed_xml', 'capture_timeout'):
            assert not list((p / 'shots').glob('sa_hub_*.xml')), mode
        print(f'PASS {mode}: actual App Hub fixture + unchanged full-smoke result gate', flush=True)
print('ALL PASSED: 13 App Hub fixtures; Bash syntax for every run block and generated smoke script')
