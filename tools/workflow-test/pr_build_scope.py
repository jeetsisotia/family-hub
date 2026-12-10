"""Check the Android PR build's change detection (run from the repository root).

Runs the real 'Decide whether Android code changed' step in throwaway git repositories and checks that only
web/docs-only changes skip the build, while app, build, workflow, tool and mixed changes always build.
"""
from pathlib import Path
import os, subprocess, tempfile
import yaml

ROOT = Path(__file__).resolve().parents[2]
wf = yaml.safe_load((ROOT / '.github/workflows/android-pr-build.yml').read_text())
steps = wf['jobs']['assemble-debug']['steps']
scope = next(s for s in steps if s.get('id') == 'scope')
script = scope['run'].replace('git fetch --no-tags --depth=1 origin "$BASE"', ':')
for s in steps[steps.index(scope) + 1:]:
    assert 'steps.scope.outputs.android' in str(s.get('if', '')), f"step not guarded: {s.get('name')}"


def decide(files):
    with tempfile.TemporaryDirectory() as d:
        g = lambda *a: subprocess.run(['git', *a], cwd=d, check=True, capture_output=True)
        g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't')
        Path(d, 'seed').write_text('x'); g('add', '.'); g('commit', '-qm', 'base')
        base = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=d, capture_output=True, text=True).stdout.strip()
        for f in files:
            p = Path(d, f); p.parent.mkdir(parents=True, exist_ok=True); p.write_text('y')
        g('add', '.'); g('commit', '-qm', 'change', '--allow-empty')
        out = Path(d, 'out'); env = {**os.environ, 'BASE': base, 'GITHUB_OUTPUT': str(out)}
        subprocess.run(['bash', '-e', '-c', script], cwd=d, env=env, check=True, capture_output=True)
        return out.read_text().strip()


assert decide(['web/app.js', 'docs/x.md', 'tools/web-test/a.mjs', 'README.md']) == 'android=false'
for files in (['app/src/main/A.kt'], ['web/app.js', 'app/build.gradle.kts'], ['.github/workflows/x.yml'],
              ['tools/family-apk/seal.sh'], ['app/src/main/assets/whats-new.json', 'web/whats-new.json'],
              ['gradle/libs.versions.toml'], ['firebase/firestore.rules'], []):
    assert decide(files) == 'android=true', files
print('ALL PASSED: Android PR build skips only web/docs-only changes; every later step is guarded')
