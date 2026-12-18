#!/usr/bin/env python3
"""QA regression: release publication must depend on every mandatory verification job (owner strategy 18 Dec; roadmap 2.1/A02 calls).

Static check of .github/workflows/build-apk.yml. Run from the repo root. Needs PyYAML only if available; otherwise a text fallback is used.
Findings (not failures) unless QA_STRICT_GATES=1, so it can be wired in before the release owner changes the workflow.
"""
import os, re, sys

WF = '.github/workflows/build-apk.yml'
STRICT = os.environ.get('QA_STRICT_GATES') == '1'
failures = findings = 0


def check(name, ok, detail=''):
    global failures
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f' -> {detail}'))
    failures += 0 if ok else 1


def finding(fid, ok, text):
    global failures, findings
    if ok:
        print(f'PASS {fid}')
    else:
        print(f'FINDING {fid} {text}')
        findings += 1
        failures += 1 if STRICT else 0


def jobs_of(text):
    """job name -> its block of text (jobs are the 2-space-indented keys under 'jobs:')."""
    lines = text.split('\n')
    start = next(i for i, l in enumerate(lines) if l.startswith('jobs:'))
    out, cur = {}, None
    for l in lines[start + 1:]:
        m = re.match(r'^  ([A-Za-z0-9_-]+):\s*$', l)
        if m:
            cur = m.group(1); out[cur] = []
        elif cur is not None:
            out[cur].append(l)
    return {k: '\n'.join(v) for k, v in out.items()}


def needs_of(block):
    m = re.search(r'^    needs:\s*(\[[^\]]*\]|\S+)', block, re.M)
    if not m:
        return []
    return [x.strip() for x in m.group(1).strip('[]').split(',') if x.strip()]


def main():
    text = open(WF).read()
    jobs = jobs_of(text)
    check('workflow has the expected release jobs', {'build', 'smoke-test', 'smoke-gate', 'upgrade-check', 'publish-release', 'call-android16'} <= set(jobs), sorted(jobs))
    pub = jobs['publish-release']
    needs = needs_of(pub)
    for j in ('smoke-test', 'smoke-gate', 'upgrade-check'):
        check(f'publish-release requires {j}', j in needs and f"needs.{j}.result == 'success'" in pub, needs)
    c16 = jobs['call-android16']
    finding('GATE-1', 'call-android16' in needs and "needs.call-android16.result == 'success'" in pub,
            'publish-release does not require call-android16 to succeed (needs=' + str(needs) + ')')
    finding('GATE-2', not re.search(r'^    continue-on-error:\s*true', c16, re.M),
            'call-android16 is continue-on-error: true, so its failure never fails the run')
    check('call-android16 really runs the calls script on API 36', 'android16-calls.sh' in c16 and re.search(r'api-level:\s*36', c16) is not None)
    # self-test of the parser on a synthetic workflow (the fix must satisfy this test)
    syn = ("jobs:\n  a:\n    runs-on: x\n  call:\n    needs: a\n  publish-release:\n    needs: [a, call]\n"
           "    if: ${{ needs.a.result == 'success' && needs.call.result == 'success' }}\n")
    sj = jobs_of(syn)
    check('parser self-test: needs/if of a gated publish job are understood', needs_of(sj['publish-release']) == ['a', 'call'] and "needs.call.result == 'success'" in sj['publish-release'])
    print('ALL PASSED (%d findings)' % findings if failures == 0 else 'FAILURES: %d' % failures)
    sys.exit(1 if failures else 0)


main()
