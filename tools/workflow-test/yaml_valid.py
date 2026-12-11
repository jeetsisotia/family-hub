"""Every workflow file parses as YAML (a bad file fails silently on GitHub as a 'workflow file issue')."""
from pathlib import Path
import yaml
ROOT = Path(__file__).resolve().parents[2]
bad = []
for f in sorted((ROOT / '.github/workflows').glob('*.yml')):
    try:
        d = yaml.safe_load(f.read_text())
        assert isinstance(d, dict) and 'jobs' in d, 'no jobs'
    except Exception as e:
        bad.append(f'{f.name}: {e}'.splitlines()[0])
print('\n'.join(bad) if bad else 'ALL PASSED (workflow YAML)')
raise SystemExit(1 if bad else 0)
